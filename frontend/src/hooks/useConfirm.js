import { useState } from 'react';

export function useConfirm() {
  const [state, setState] = useState({
    isOpen: false,
    title: '',
    message: '',
    variant: 'danger',
    requireReason: false,
    reasonLabel: '',
    onConfirm: null,
  });

  const askConfirm = (options) => {
    setState({
      isOpen: true,
      title: options.title || '',
      message: options.message || '',
      variant: options.variant || 'danger',
      requireReason: Boolean(options.requireReason),
      reasonLabel: options.reasonLabel || '',
      onConfirm: options.onConfirm,
    });
  };

  const closeConfirm = () => {
    setState((prev) => ({ ...prev, isOpen: false, onConfirm: null }));
  };

  return { confirmState: state, askConfirm, closeConfirm };
}
