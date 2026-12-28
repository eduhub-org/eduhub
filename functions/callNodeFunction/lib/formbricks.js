import * as config from './config.js';

/**
 * Fetches all Formbricks responses for a survey, handling pagination automatically.
 * The Formbricks v1 Management API returns at most `limit` responses per request
 * and supports `skip` for offset-based pagination.
 *
 * @param {string} formbricksApiUrl - Base URL of Formbricks instance (e.g. "https://app.formbricks.com")
 * @param {string} surveyId - Formbricks survey ID
 * @param {string} apiKey - Formbricks Management API key
 * @param {Object} [logger] - Optional Winston logger instance
 * @param {number} [pageSize=100] - Number of responses per page (max ~250 for v1)
 * @returns {Promise<Array>} All response objects for the survey
 */
export async function fetchAllFormbricksResponses(formbricksApiUrl, surveyId, apiKey, logger, pageSize = 100) {
  const allResponses = [];
  let skip = 0;
  const MAX_PAGES = 50; // safety limit to avoid infinite loops

  for (let page = 0; page < MAX_PAGES; page++) {
    const url = new URL(`${formbricksApiUrl}/api/v1/management/responses`);
    url.searchParams.append('surveyId', surveyId);
    url.searchParams.append('limit', String(pageSize));
    url.searchParams.append('skip', String(skip));

    logger?.debug('Fetching Formbricks responses page', { page, skip, pageSize, surveyId });

    const res = await fetch(url.toString(), {
      method: 'GET',
      headers: {
        'x-api-key': apiKey,
        'Content-Type': 'application/json',
      },
    });

    if (!res.ok) {
      const errorText = await res.text();
      logger?.error(`Failed to fetch responses page ${page}: ${res.status}`, { errorText });
      throw new Error(`Failed to fetch Formbricks responses: ${res.status} - ${errorText}`);
    }

    const body = await res.json();
    const pageData = body.data || [];

    allResponses.push(...pageData);

    if (pageData.length < pageSize) {
      break; // last page
    }

    skip += pageData.length;
  }

  logger?.debug('Finished paginated fetch of Formbricks responses', {
    surveyId,
    totalFetched: allResponses.length,
  });

  return allResponses;
}

/**
 * Shared Formbricks utilities for URL validation and extraction.
 * Enforces HTTPS, validates against trusted origins, and parses survey URL.
 * Used by getFormbricksResponses, saveCourseFormbricksEnrollmentSurvey and
 * syncFormbricksResponses for consistent validation.
 *
 * @param {string} surveyUrl - The Formbricks survey URL to validate
 * @param {Object} logger - Winston logger instance for error logging
 * @returns {Object|null} Object with baseUrl and surveyId, or null if validation fails
 */
export function validateAndExtractFormbricksSurvey(surveyUrl, logger) {
  if (!surveyUrl) return null;

  try {
    const urlObj = new URL(surveyUrl);

    // 1. Enforce HTTPS only to prevent protocol smuggling and ensure encryption
    if (urlObj.protocol !== 'https:') {
      logger?.error('SSRF protection: Non-HTTPS URL rejected', { surveyUrl });
      return null;
    }

    // 2. Validate against trusted origins
    const trustedOrigins = [];
    if (config.formbricksTrustedOrigins()) {
      const origins = config.formbricksTrustedOrigins().split(',').map(o => o.trim()).filter(Boolean);
      for (const origin of origins) {
        try {
          const trustedUrl = new URL(origin);
          trustedOrigins.push(trustedUrl.origin);
        } catch (e) {
          logger?.warn('SSRF protection: Invalid trusted origin in FORMBRICKS_TRUSTED_ORIGINS', { origin });
        }
      }
    }
    const formbricksUrl = config.formbricksApiUrl();
    if (formbricksUrl) {
      try {
        const trustedUrl = new URL(formbricksUrl);
        trustedOrigins.push(trustedUrl.origin);
      } catch (e) {
        logger?.warn('SSRF protection: Invalid FORMBRICKS_API_URL or FORMBRICKS_BASE_URL', { url: formbricksUrl });
      }
    }

    if (trustedOrigins.length === 0) {
      logger?.error('SSRF protection: No trusted origins configured. Set FORMBRICKS_API_URL, FORMBRICKS_BASE_URL, or FORMBRICKS_TRUSTED_ORIGINS');
      return null;
    }

    const originMatch = trustedOrigins.includes(urlObj.origin);
    if (!originMatch) {
      logger?.error('SSRF protection: Untrusted origin rejected', {
        surveyUrl,
        origin: urlObj.origin,
        trustedOrigins
      });
      return null;
    }

    // 3. Validate path pattern: must be /s/{surveyId}
    const pathMatch = urlObj.pathname.match(/^\/s\/([a-zA-Z0-9_-]+)$/);
    if (!pathMatch) {
      logger?.error('SSRF protection: Invalid path pattern', {
        surveyUrl,
        pathname: urlObj.pathname,
        expectedPattern: '/s/{surveyId}'
      });
      return null;
    }

    const surveyId = pathMatch[1];
    const baseUrl = urlObj.origin;
    return { baseUrl, surveyId };
  } catch (error) {
    logger?.error('SSRF protection: URL parsing failed', {
      surveyUrl,
      error: error.message
    });
    return null;
  }
}
