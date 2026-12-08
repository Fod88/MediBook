import { useCallback, useEffect, useState } from 'react';
import { useLanguage } from '../context/LanguageContext';

export function useAsync(asyncFn, deps = [], immediate = true) {
  const { t } = useLanguage();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(immediate);
  const [error, setError] = useState(null);

  const execute = useCallback(async (...args) => {
    setLoading(true);
    setError(null);
    try {
      const result = await asyncFn(...args);
      setData(result);
      return result;
    } catch (err) {
      let msg = err?.message || t('errors.generic');
      if (err?.status === 429) {
        msg = t('errors.rateLimit', { seconds: err.retryAfter || 60 });
      } else if (err?.status === 403) {
        msg = t('errors.forbidden');
      } else if (err?.status === 409) {
        msg = t('errors.conflict');
      } else if (err?.status === 0) {
        msg = t('errors.network');
      }
      setError({ message: msg, raw: err });
      return null;
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useEffect(() => {
    if (immediate) {
      execute();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [execute]);

  return { data, setData, loading, error, refetch: execute };
}
