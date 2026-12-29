import React, { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { gql } from '@apollo/client';
import { DocumentNode } from 'graphql';
import { Button, IconButton, Divider, ToggleButton, ToggleButtonGroup } from '@mui/material';
import {
  FormatBold,
  FormatItalic,
  FormatUnderlined,
  FormatListBulleted,
  FormatListNumbered,
  Code,
  Visibility,
  Link as LinkIcon,
} from '@mui/icons-material';
import { useDebouncedCallback } from 'use-debounce';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import CharacterCount from '@tiptap/extension-character-count';
import Link from '@tiptap/extension-link';
import DOMPurify from 'dompurify';
import { useTranslations } from 'next-intl';
import { useRoleMutation } from '../../hooks/authedMutation';
import NotificationSnackbar from '../common/dialogs/NotificationSnackbar';
import { LinkDialog } from '../common/dialogs/LinkDialog';

export type EditorVariable = { text: string; label: string; categories?: string[] };

/**
 * Determine template category based on template type.
 * ORGANIZER_ADDED, SESSION_SPEAKER_ADDED and INSTRUCTOR_CERTIFICATE_READY use the 'organizer' category (user +
 * course placeholders only, no enrollment dates).
 */
export function getTemplateCategory(templateType?: string): string {
  if (!templateType) return 'enrollment';

  const sessionTemplates = ['SESSION_REMINDER'];
  const enrollmentTemplates = [
    'APPLICATION_RECEIVED',
    'APPLICATION_CONFIRMED',
    'INVITE',
    'DECLINE',
    'REGISTRATION_CONFIRMED',
  ];
  const generalTemplates = ['USER_CREATED'];
  const organizerTemplates = ['ORGANIZER_ADDED', 'SESSION_SPEAKER_ADDED', 'INSTRUCTOR_CERTIFICATE_READY'];
  // Cancellation request of a paid enrollment: [User:*] is the recipient, the
  // participant has their own [Cancellation:*] placeholders.
  const cancellationRequestTemplates = ['CANCELLATION_REQUEST_ORGANIZER', 'CANCELLATION_REQUEST_CONFIRMATION'];
  // Event Announcement mails go to the Approvers, listed by email address only.
  const announcementTemplates = [
    'EVENT_ANNOUNCEMENT_DRAFTED',
    'EVENT_ANNOUNCEMENT_REMINDER',
    'EVENT_ANNOUNCEMENT_CORRECTED',
    'EVENT_ANNOUNCEMENT_UNPUBLISHED',
  ];
  // The end of a paid application (#2374): [User:*] is the applicant, the money is what goes back.
  const applicationRefundTemplates = ['APPLICATION_DECLINED_PAID', 'APPLICATION_WITHDRAWN_PAID'];
  // Ticket refunds and cancellations (#2338): [User:*] is the organizer or the buyer, the Ticket's
  // holder and the money have their own [Refund:*] placeholders.
  const refundTemplates = [
    'REFUND_FAILED_ORGANIZER',
    'TICKET_CANCELLED_BUYER_NOTICE',
    'CREDIT_NOTE_ISSUED',
    'CREDIT_NOTE_FAILED_ORGANIZER',
    'TICKET_HOLDER_DELETED_ORGANIZER',
  ];
  // A whole Ticket order (#2358): [User:*] is the buyer.
  const ticketOrderTemplates = ['TICKET_ORDER_CONFIRMED'];
  // The receipt of a withdrawal from the contract (#2358): [User:*] is the buyer.
  const orderRevokedTemplates = ['ORDER_REVOKED'];
  // Paid applications nobody decided on (#2357): [User:*] is the organizer.
  const undecidedApplicationsTemplates = ['UNDECIDED_APPLICATIONS_REMINDER'];
  // StuJo job board mails address employers, not participants, so none of the
  // enrollment placeholders apply to them.
  const jobPostingTemplates = [
    'JOB_POSTING_PUBLISHED',
    'JOB_POSTING_EXPIRED',
    'JOB_POSTING_ADMIN_NOTICE',
    'JOB_POSTING_PAYMENT_FAILED',
    'JOB_POSTING_INVOICE',
  ];
  // Also on the job board, but about an organization's access rather than a
  // posting, so they get their own placeholders instead of the posting ones.
  const organizationClaimTemplates = [
    'JOB_ORGANIZATION_CLAIMED',
    'JOB_ORGANIZATION_ACCESS_REQUEST',
  ];

  if (sessionTemplates.includes(templateType)) return 'session';
  if (enrollmentTemplates.includes(templateType)) return 'enrollment';
  if (generalTemplates.includes(templateType)) return 'general';
  if (organizerTemplates.includes(templateType)) return 'organizer';
  if (cancellationRequestTemplates.includes(templateType)) return 'cancellationrequest';
  if (announcementTemplates.includes(templateType)) return 'announcement';
  if (applicationRefundTemplates.includes(templateType)) return 'applicationrefund';
  if (refundTemplates.includes(templateType)) return 'refund';
  if (ticketOrderTemplates.includes(templateType)) return 'ticketorder';
  if (orderRevokedTemplates.includes(templateType)) return 'orderrevoked';
  if (undecidedApplicationsTemplates.includes(templateType)) return 'undecidedapplications';
  if (jobPostingTemplates.includes(templateType)) return 'jobposting';
  if (organizationClaimTemplates.includes(templateType)) return 'organizationclaim';

  return 'enrollment';
}

export const CERTIFICATE_HTML_VARIABLES: EditorVariable[] = [
  { text: '{{ template }}', label: 'Background image' },
  { text: '{{ full_name }}', label: 'Full name' },
  { text: '{{ course_name }}', label: 'Course name' },
  { text: '{{ semester }}', label: 'Program title' },
  { text: '{{ event_entries }}', label: 'Attended sessions (HTML list)' },
  { text: '{{ ECTS }}', label: 'ECTS' },
  { text: '{{ learningGoalsList }}', label: 'Learning goals (achievement)' },
  { text: '{{ praxisprojekt }}', label: 'Project title (achievement)' },
];

export const INSTRUCTOR_INVOICE_HTML_VARIABLES: EditorVariable[] = [
  { text: '{{ full_name }}', label: 'Instructor full name' },
  { text: '{{ first_name }}', label: 'Instructor first name' },
  { text: '{{ last_name }}', label: 'Instructor last name' },
  { text: '{{ email }}', label: 'Instructor email' },
  { text: '{{ course_name }}', label: 'Course name' },
  { text: '{{ semester }}', label: 'Program title' },
  { text: '{{ amount }}', label: "Instructor's amount" },
  { text: '{{ total_amount }}', label: 'Total course fee' },
  { text: '{% for i in instructors %}{{ i.full_name }}: {{ i.amount }}<br/>{% endfor %}', label: 'All instructors and amounts' },
  { text: '{{ date }}', label: 'Date' },
];

export const INSTRUCTOR_CERTIFICATE_HTML_VARIABLES: EditorVariable[] = [
  { text: '{{ template }}', label: 'Background image (attendance template of the program)' },
  { text: '{{ full_name }}', label: 'Instructor full name' },
  { text: '{{ course_name }}', label: 'Course name' },
  { text: '{{ semester }}', label: 'Program title' },
  { text: '{{ session_entries }}', label: 'Course sessions (HTML list items)' },
  { text: '{{ ECTS }}', label: 'ECTS' },
  { text: '{{ date }}', label: 'Date' },
];

const EMAIL_PLACEHOLDERS: EditorVariable[] = [
  { text: '[User:FirstName]', label: 'User Firstname', categories: ['enrollment', 'session', 'general', 'organizer', 'cancellationrequest', 'refund', 'applicationrefund', 'undecidedapplications', 'ticketorder', 'orderrevoked'] },
  { text: '[User:LastName]', label: 'User Lastname', categories: ['enrollment', 'session', 'general', 'organizer', 'cancellationrequest', 'refund', 'applicationrefund', 'undecidedapplications', 'ticketorder', 'orderrevoked'] },
  { text: '[Enrollment:CourseId--Course:Name]', label: 'Course Name', categories: ['enrollment', 'session', 'organizer', 'cancellationrequest', 'refund', 'applicationrefund', 'undecidedapplications', 'ticketorder', 'orderrevoked', 'announcement'] },
  { text: '[Course:StartTime]', label: 'Course Start', categories: ['enrollment', 'applicationrefund'] },
  { text: '[Course:EndTime]', label: 'Course End', categories: ['enrollment', 'applicationrefund'] },
  { text: '[Course:DateTime]', label: 'Course Date & Time', categories: ['enrollment', 'ticketorder'] },
  { text: '[Course:LocationList]', label: 'Course Locations', categories: ['enrollment', 'ticketorder'] },
  { text: '[#if:CourseDateTime][/if:CourseDateTime]', label: 'Block: has date', categories: ['enrollment', 'ticketorder'] },
  { text: '[#if:CourseLocation][/if:CourseLocation]', label: 'Block: has location', categories: ['enrollment', 'ticketorder'] },
  { text: '[#if:Online][/if:Online]', label: 'Block: takes place online', categories: ['enrollment'] },
  { text: '[#if:Calendar][/if:Calendar]', label: 'Block: calendar attached', categories: ['enrollment'] },
  { text: '[Enrollment:CreatedAt]', label: 'Application Date', categories: ['enrollment'] },
  { text: '[Order:BuyerName]', label: 'Ticket Buyer', categories: ['enrollment'] },
  { text: '[Enrollment:ExpirationDate]', label: 'Expiration Date', categories: ['enrollment'] },
  { text: '[Enrollment:CourseLink]', label: 'Course Link', categories: ['enrollment', 'session', 'organizer', 'refund', 'applicationrefund', 'ticketorder', 'orderrevoked'] },
  { text: '[Session:Title]', label: 'Session Title', categories: ['session'] },
  { text: '[Session:StartDateTime]', label: 'Session Start', categories: ['session'] },
  { text: '[Session:DateTimeRange]', label: 'Session Date & Time', categories: ['session', 'announcement'] },
  { text: '[Session:Location]', label: 'Session Location', categories: ['session'] },
  { text: '[Session:Duration]', label: 'Session Duration', categories: ['session'] },
  { text: '[System:PasswordResetLink]', label: 'Password Reset Link', categories: ['general'] },
  { text: '[System:PortalUrl]', label: 'Portal URL', categories: ['general', 'organizer', 'ticketorder', 'orderrevoked'] },
  { text: '[System:PrivacyPolicyLink]', label: 'Privacy Policy Link', categories: ['general', 'organizer', 'ticketorder', 'orderrevoked'] },
  { text: '[System:Terms]', label: 'Terms (AGB), full text', categories: ['enrollment', 'ticketorder'] },
  { text: '[Order:CreatedAt]', label: 'Order Date', categories: ['ticketorder', 'orderrevoked'] },
  { text: '[Revocation:OrderNumber]', label: 'Order Number', categories: ['orderrevoked'] },
  { text: '[Revocation:Email]', label: 'Buyer Email', categories: ['orderrevoked'] },
  { text: '[Revocation:ReceivedAt]', label: 'Withdrawal Received (date and time)', categories: ['orderrevoked'] },
  { text: '[Order:TicketList]', label: 'Tickets in the Order', categories: ['ticketorder'] },
  { text: '[Order:TotalCost]', label: 'Order Total', categories: ['ticketorder'] },
  { text: '[#if:OrderPaid][/if:OrderPaid]', label: 'Block: order cost something', categories: ['ticketorder'] },
  // StuJo job board. Substituted by the two local replacers in
  // lib/stripeJobPosting.ts and publishJobPosting/index.js, not by the shared
  // registry in emailTemplateVariables.js.
  { text: '[JobPosting:Title]', label: 'Posting Title', categories: ['jobposting'] },
  { text: '[JobPosting:Type]', label: 'Posting Category', categories: ['jobposting'] },
  { text: '[JobPosting:PublishedAt]', label: 'Published Date', categories: ['jobposting'] },
  { text: '[JobPosting:ExpiresAt]', label: 'Expiry Date', categories: ['jobposting'] },
  { text: '[JobPosting:Payment]', label: 'Payment Summary', categories: ['jobposting'] },
  { text: '[JobPosting:DashboardUrl]', label: 'Employer Dashboard Link', categories: ['jobposting'] },
  { text: '[JobPosting:RepostUrl]', label: 'Repost Link', categories: ['jobposting'] },
  { text: '[JobPosting:AdminUrl]', label: 'Admin Link', categories: ['jobposting'] },
  { text: '[JobPosting:TermsAcceptedAt]', label: 'Terms Accepted Date', categories: ['jobposting'] },
  { text: '[Organization:Name]', label: 'Employer Name', categories: ['jobposting', 'organizationclaim'] },
  { text: '[Invoice:Number]', label: 'Invoice Number', categories: ['jobposting'] },
  { text: '[Invoice:Date]', label: 'Invoice Date', categories: ['jobposting'] },
  { text: '[Invoice:NetTotal]', label: 'Invoice Net', categories: ['jobposting'] },
  { text: '[Invoice:VatRate]', label: 'VAT Rate', categories: ['jobposting'] },
  { text: '[Invoice:VatTotal]', label: 'VAT Amount', categories: ['jobposting'] },
  { text: '[Invoice:GrossTotal]', label: 'Invoice Gross', categories: ['jobposting'] },
  { text: '[Invoice:HostedUrl]', label: 'Invoice Online Link', categories: ['jobposting'] },
  { text: '[Invoice:PaymentStatus]', label: 'Payment Status', categories: ['jobposting'] },
  { text: '[Legal:TermsUrl]', label: 'Terms URL', categories: ['jobposting'] },
  // Conditional blocks, offered as chips so a deleted one can be rebuilt.
  { text: '[#if:Invoice][/if:Invoice]', label: 'Block: has invoice', categories: ['jobposting'] },
  { text: '[#if:InvoicePdf][/if:InvoicePdf]', label: 'Block: PDF attached', categories: ['jobposting'] },
  { text: '[#if:InvoiceLink][/if:InvoiceLink]', label: 'Block: invoice link', categories: ['jobposting'] },
  { text: '[#if:InvoicePending][/if:InvoicePending]', label: 'Block: invoice follows', categories: ['jobposting'] },
  // Organization claim (StuJo self-service onboarding). Unlike the posting mails
  // above these go through queueEmail and the shared registry in
  // emailTemplateVariables.js, so a chip here has a real substitution behind it.
  { text: '[OrganizationClaim:UserName]', label: 'Person Name', categories: ['organizationclaim'] },
  { text: '[OrganizationClaim:UserEmail]', label: 'Person Email', categories: ['organizationclaim'] },
  { text: '[OrganizationClaim:Verification]', label: 'Claim Check', categories: ['organizationclaim'] },
  { text: '[OrganizationClaim:AdminUrl]', label: 'Access Admin Link', categories: ['organizationclaim'] },
  { text: '[OrganizationClaim:ContactEmail]', label: 'StuJo Contact Email', categories: ['organizationclaim'] },
  { text: '[#if:TermsAccepted][/if:TermsAccepted]', label: 'Block: consent date', categories: ['jobposting'] },
  // Cancellation request of a paid enrollment (sendCancellationRequestEmail).
  { text: '[Cancellation:ParticipantName]', label: 'Participant Name', categories: ['cancellationrequest'] },
  { text: '[Cancellation:ParticipantEmail]', label: 'Participant Email', categories: ['cancellationrequest'] },
  { text: '[Cancellation:RequestedAt]', label: 'Request Date', categories: ['cancellationrequest'] },
  { text: '[Cancellation:Reason]', label: 'Reason (block)', categories: ['cancellationrequest'] },
  { text: '[Cancellation:ManageLink]', label: 'Course Management Link', categories: ['cancellationrequest'] },
  { text: '[EventAnnouncement:DraftsLink]', label: 'News Drafts Link', categories: ['announcement'] },
  { text: '[EventAnnouncement:CorrectionText]', label: 'Posted Correction', categories: ['announcement'] },
  { text: '[Refund:BuyerName]', label: 'Buyer Name', categories: ['refund'] },
  { text: '[Refund:BuyerEmail]', label: 'Buyer Email', categories: ['refund'] },
  { text: '[Refund:ParticipantName]', label: 'Ticket Holder Name', categories: ['refund'] },
  { text: '[Refund:Amount]', label: 'Refund Amount', categories: ['refund', 'applicationrefund'] },
  { text: '[Refund:FailureReason]', label: 'Stripe Failure Reason', categories: ['refund'] },
  { text: '[Refund:ManageLink]', label: 'Course Management Link', categories: ['refund'] },
  { text: '[CreditNote:Number]', label: 'Credit Note Number', categories: ['refund'] },
  { text: '[CreditNote:PdfUrl]', label: 'Credit Note PDF Link', categories: ['refund'] },
  { text: '[#if:RefundAfterDebit][/if:RefundAfterDebit]', label: 'Block: direct debit not collected yet', categories: ['applicationrefund'] },
  { text: '[#if:RetryInEduHub][/if:RetryInEduHub]', label: 'Block: refund can be retried', categories: ['refund'] },
  { text: '[#if:SettleByHand][/if:SettleByHand]', label: 'Block: settle refund by hand', categories: ['refund'] },
  { text: '[Applications:UndecidedCount]', label: 'Undecided Applications', categories: ['undecidedapplications'] },
  { text: '[Applications:DeclineDate]', label: 'Automatic Decline Date', categories: ['undecidedapplications'] },
  { text: '[Applications:ManageLink]', label: 'Applications Link', categories: ['undecidedapplications'] },
  { text: '[#if:BeforeStart][/if:BeforeStart]', label: 'Block: first Session is set', categories: ['undecidedapplications'] },
  { text: '[#if:NoSessionDate][/if:NoSessionDate]', label: 'Block: no Session date', categories: ['undecidedapplications'] },
];

const sanitizeEmailHtml = (content: string): string =>
  DOMPurify.sanitize(content, {
    ALLOWED_TAGS: [
      'p', 'br', 'strong', 'b', 'em', 'i', 'u', 'ul', 'ol', 'li', 'a',
      'span', 'div', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote',
    ],
    ALLOWED_ATTR: ['href', 'target', 'rel', 'class', 'style'],
    ALLOW_DATA_ATTR: false,
  });

interface EmailEditorProps {
  itemId: number;
  value: string;
  updateValueMutation?: DocumentNode;
  /** Maps editor content to GraphQL mutation variables (default: { id, content }). */
  updateVariablesMapper?: (content: string, itemId: number) => Record<string, unknown>;
  refetchQueries?: string[];
  onValueUpdated?: (data: unknown) => void;
  placeholder?: string;
  maxLength?: number;
  className?: string;
  templateType?: string;
  /** Override placeholder chips (certificate Jinja variables, etc.). */
  variables?: EditorVariable[];
  /** HTML-only mode: no Visual editor, no DOMPurify (preserves Jinja2). */
  htmlOnly?: boolean;
}

const EmailEditor: React.FC<EmailEditorProps> = ({
  itemId,
  value,
  updateValueMutation,
  updateVariablesMapper,
  refetchQueries = [],
  onValueUpdated,
  placeholder,
  maxLength = 5000,
  className = '',
  templateType,
  variables,
  htmlOnly = false,
}) => {
  const t = useTranslations('common');
  const [isHtmlMode, setIsHtmlMode] = useState(htmlOnly);
  const [showSavedNotification, setShowSavedNotification] = useState(false);
  const [linkDialogOpen, setLinkDialogOpen] = useState(false);
  const [currentLinkUrl, setCurrentLinkUrl] = useState('');
  const [htmlContent, setHtmlContent] = useState(value);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const savedTextareaSelectionRef = useRef({ start: 0, end: 0 });

  const [updateContent] = useRoleMutation(
    updateValueMutation ||
      gql`
        mutation NoOp {
          __typename
        }
      `,
    {
      onError: (error) => console.error('Error updating content:', error),
      onCompleted: (data) => {
        onValueUpdated?.(data);
        setShowSavedNotification(true);
      },
      refetchQueries,
    }
  );

  const prepareContentForSave = useCallback(
    (newContent: string) => (htmlOnly ? newContent : sanitizeEmailHtml(newContent)),
    [htmlOnly]
  );

  const persistContent = useCallback(
    (newContent: string) => {
      const prepared = prepareContentForSave(newContent);
      if (updateValueMutation) {
        const variablesPayload = updateVariablesMapper
          ? updateVariablesMapper(prepared, itemId)
          : { id: itemId, content: prepared };
        updateContent({ variables: variablesPayload });
      } else if (onValueUpdated) {
        onValueUpdated({ content: prepared });
      }
      setShowSavedNotification(!!updateValueMutation);
    },
    [prepareContentForSave, updateValueMutation, updateVariablesMapper, itemId, updateContent, onValueUpdated]
  );

  const debouncedUpdate = useDebouncedCallback(persistContent, 1000);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: false }),
      Link.configure({
        openOnClick: false,
        HTMLAttributes: { class: 'text-blue-600 hover:text-blue-800 underline' },
      }),
      Placeholder.configure({ placeholder }),
      CharacterCount.configure({ limit: maxLength }),
    ],
    content: value,
    onUpdate: ({ editor: ed }) => {
      if (!htmlOnly) {
        debouncedUpdate(ed.getHTML());
      }
    },
    immediatelyRender: false,
    editable: !htmlOnly,
  });

  useEffect(() => {
    if (htmlOnly) {
      setHtmlContent(value);
      return;
    }
    if (editor && !editor.isDestroyed) {
      const { from, to } = editor.state.selection;
      editor.commands.setContent(value, false);
      editor.commands.setTextSelection({ from, to });
    }
    setHtmlContent(value);
  }, [value, editor, htmlOnly]);

  const handleHtmlContentChange = (event: React.ChangeEvent<HTMLTextAreaElement>) => {
    const newContent = event.target.value;
    // Persist the raw value; persistContent sanitizes once via prepareContentForSave.
    setHtmlContent(newContent);
    if (!htmlOnly && editor) {
      editor.commands.setContent(newContent, false);
    }
    debouncedUpdate(newContent);
  };

  const toggleHtmlMode = () => {
    if (htmlOnly) return;
    const newMode = !isHtmlMode;
    setIsHtmlMode(newMode);
    if (newMode) {
      setHtmlContent(editor?.getHTML() || '');
    } else {
      editor?.commands.setContent(htmlContent, false);
    }
  };

  const saveTextareaSelection = useCallback(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    savedTextareaSelectionRef.current = {
      start: textarea.selectionStart,
      end: textarea.selectionEnd,
    };
  }, []);

  const insertIntoTextarea = useCallback(
    (text: string) => {
      const textarea = textareaRef.current;
      const start = textarea?.selectionStart ?? savedTextareaSelectionRef.current.start;
      const end = textarea?.selectionEnd ?? savedTextareaSelectionRef.current.end;
      const newCursorPos = start + text.length;

      setHtmlContent((prev) => {
        const next = prev.slice(0, start) + text + prev.slice(end);
        debouncedUpdate(next);
        return next;
      });

      requestAnimationFrame(() => {
        const ta = textareaRef.current;
        if (!ta) return;
        ta.focus();
        ta.setSelectionRange(newCursorPos, newCursorPos);
        savedTextareaSelectionRef.current = { start: newCursorPos, end: newCursorPos };
      });
    },
    [debouncedUpdate]
  );

  const insertPlaceholder = useCallback(
    (text: string) => {
      if (isHtmlMode || htmlOnly) {
        insertIntoTextarea(text);
      } else {
        editor?.chain().focus().insertContent(text).run();
      }
    },
    [editor, isHtmlMode, htmlOnly, insertIntoTextarea]
  );

  /** Keep editor/textarea focused so insertions use the current selection, not the end. */
  const handleVariableChipMouseDown = (event: React.MouseEvent) => {
    event.preventDefault();
  };

  const setLink = useCallback(() => {
    if (!editor) return;
    setCurrentLinkUrl(editor.getAttributes('link').href || '');
    setLinkDialogOpen(true);
  }, [editor]);

  const handleLinkConfirm = useCallback((url: string) => {
    if (!editor) return;
    if (url.trim() === '') {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
    } else {
      editor.chain().focus().extendMarkRange('link').setLink({ href: url.trim() }).run();
    }
  }, [editor]);

  const handleLinkRemove = useCallback(() => {
    editor?.chain().focus().extendMarkRange('link').unsetLink().run();
  }, [editor]);

  const formatButtons = [
    { command: 'toggleBold', icon: <FormatBold />, title: 'Bold (Ctrl+B)' },
    { command: 'toggleItalic', icon: <FormatItalic />, title: 'Italic (Ctrl+I)' },
    { command: 'toggleUnderline', icon: <FormatUnderlined />, title: 'Underline (Ctrl+U)' },
    { command: 'toggleBulletList', icon: <FormatListBulleted />, title: 'Bullet List' },
    { command: 'toggleOrderedList', icon: <FormatListNumbered />, title: 'Numbered List' },
  ];

  const templateCategory = getTemplateCategory(templateType);
  const allPlaceholders = useMemo(() => {
    if (variables) return variables;
    return EMAIL_PLACEHOLDERS.filter(
      (ph) => !ph.categories || ph.categories.includes(templateCategory)
    );
  }, [variables, templateCategory]);

  const charCount = htmlOnly
    ? htmlContent.length
    : isHtmlMode
      ? htmlContent.length
      : editor?.storage.characterCount.characters() ?? 0;

  if (!htmlOnly && !editor) {
    return null;
  }

  return (
    <div className={`border border-border-primary rounded-lg light ${className}`}>
      <div className="flex flex-wrap items-center gap-2 p-3 bg-bg-secondary border-b border-border-primary rounded-t-lg text-label-primary">
        {!htmlOnly && (
          <>
            <ToggleButtonGroup
              size="small"
              value={isHtmlMode ? 'html' : 'visual'}
              exclusive
              onChange={toggleHtmlMode}
              sx={{
                '& .MuiToggleButton-root': {
                  color: 'var(--eduhub-label-secondary)',
                  '&.Mui-selected': { color: 'var(--eduhub-brand)' },
                },
              }}
            >
              <ToggleButton value="visual" size="small">
                <Visibility fontSize="small" />
                Visual
              </ToggleButton>
              <ToggleButton value="html" size="small">
                <Code fontSize="small" />
                HTML
              </ToggleButton>
            </ToggleButtonGroup>
            <Divider orientation="vertical" flexItem />
          </>
        )}

        {!htmlOnly && !isHtmlMode && editor && (
          <>
            {formatButtons.map((button) => (
              <IconButton
                key={button.command}
                size="small"
                onClick={() => (editor.chain().focus() as any)[button.command]().run()}
                color={editor.isActive(button.command.replace('toggle', '').toLowerCase()) ? 'primary' : 'default'}
                title={button.title}
                sx={{
                  color: editor.isActive(button.command.replace('toggle', '').toLowerCase())
                    ? undefined
                    : 'var(--eduhub-label-secondary)',
                }}
              >
                {button.icon}
              </IconButton>
            ))}
            <IconButton
              size="small"
              onClick={setLink}
              color={editor.isActive('link') ? 'primary' : 'default'}
              title="Add/Edit Link"
              sx={{ color: editor.isActive('link') ? undefined : 'var(--eduhub-label-secondary)' }}
            >
              <LinkIcon />
            </IconButton>
            <Divider orientation="vertical" flexItem />
          </>
        )}

        <div className="flex flex-wrap gap-1">
          {allPlaceholders.map((ph) => (
            <Button
              key={ph.text}
              size="small"
              variant="outlined"
              onMouseDown={handleVariableChipMouseDown}
              onClick={() => insertPlaceholder(ph.text)}
              sx={{
                fontSize: '0.7rem',
                padding: '2px 6px',
                minHeight: 'auto',
                color: 'var(--eduhub-label-secondary)',
                borderColor: 'var(--eduhub-border-primary)',
              }}
            >
              {ph.label}
            </Button>
          ))}
        </div>
      </div>

      <div className="relative bg-fill-primary text-label-primary rounded-b-lg">
        {htmlOnly || isHtmlMode ? (
          <textarea
            ref={textareaRef}
            value={htmlContent}
            onChange={handleHtmlContentChange}
            onSelect={saveTextareaSelection}
            onKeyUp={saveTextareaSelection}
            onClick={saveTextareaSelection}
            onBlur={() => debouncedUpdate.flush()}
            placeholder={placeholder}
            className="w-full h-96 p-4 border-0 resize-y focus:outline-none font-mono text-sm bg-fill-primary text-label-primary placeholder:text-label-disabled"
            maxLength={maxLength}
          />
        ) : (
          <EditorContent
            editor={editor!}
            className="w-full min-h-64 p-4 focus:outline-none text-label-primary prose max-w-none prose-headings:text-label-primary prose-p:text-label-primary prose-strong:text-label-primary prose-li:text-label-primary [&_.ProseMirror]:min-h-64 [&_.ProseMirror]:outline-none [&_.ProseMirror]:text-label-primary"
          />
        )}

        <div className="absolute bottom-2 right-2 text-xs text-label-secondary bg-fill-primary px-2 py-1 rounded border border-border-primary">
          {charCount}/{maxLength}
        </div>
      </div>

      <NotificationSnackbar
        open={showSavedNotification}
        onClose={() => setShowSavedNotification(false)}
        message={t('notification_snackbar.saved')}
      />

      {!htmlOnly && editor && (
        <LinkDialog
          open={linkDialogOpen}
          onClose={() => setLinkDialogOpen(false)}
          onConfirm={handleLinkConfirm}
          onRemove={handleLinkRemove}
          initialUrl={currentLinkUrl}
          hasExistingLink={!!currentLinkUrl}
        />
      )}
    </div>
  );
};

export default EmailEditor;
