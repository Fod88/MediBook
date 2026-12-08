export function Button({
  children,
  variant = 'primary',
  size = 'md',
  type = 'button',
  disabled = false,
  loading = false,
  className = '',
  ...props
}) {
  const base =
    'inline-flex items-center justify-center gap-2 font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1769AA] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer';

  const variants = {
    primary: 'bg-[#1769AA] text-white hover:bg-[#12548A]',
    secondary: 'bg-[#EAF3FB] text-[#1769AA] hover:bg-[#DCEAF7]',
    outline: 'bg-white text-[#1D2939] border border-[#E4EAF1] hover:bg-[#F5F8FC]',
    danger: 'bg-[#B91C1C] text-white hover:bg-[#991B1B]',
    ghost: 'bg-transparent text-[#667085] hover:text-[#1D2939] hover:bg-[#F5F8FC]',
  };

  const sizes = {
    sm: 'text-xs px-3 py-2 min-h-[36px]',
    md: 'text-sm px-4 py-2.5 min-h-[40px]',
    lg: 'text-sm px-5 py-3 min-h-[44px]',
  };

  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`${base} ${variants[variant] || variants.primary} ${sizes[size] || sizes.md} ${className}`}
      {...props}
    >
      {loading && (
        <span
          className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin"
          aria-hidden="true"
        />
      )}
      {children}
    </button>
  );
}
