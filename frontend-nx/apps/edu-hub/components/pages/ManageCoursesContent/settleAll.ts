/** Waits until all of them are done, then fails if one of them failed. Promise.all stops waiting at the first failure. */
const settleAll = async (promises: Promise<unknown>[]) => {
  const results = await Promise.allSettled(promises);
  const failed = results.find((result): result is PromiseRejectedResult => result.status === 'rejected');
  if (failed) throw failed.reason;
};

export default settleAll;
