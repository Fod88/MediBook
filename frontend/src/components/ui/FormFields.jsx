export function Input({
  label,
  error,
  id,
  className = '',
  helperText,
  ...props
}) {
  const inputId = id || props.name;
  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      {label && (
        <label htmlFor={inputId} className="text-sm font-medium text-[#1D2939]">
          {label}
        </label>
      )}
      <input
        id={inputId}
        className={`w-full min-h-[42px] px-3.5 py-2 text-sm bg-white border rounded-lg text-[#1D2939] placeholder-[#667085]/70 transition-colors focus:outline-none focus:ring-2 focus:ring-[#1769AA]/20 ${
          error
            ? 'border-[#B91C1C] focus:border-[#B91C1C]'
            : 'border-[#E4EAF1] focus:border-[#1769AA]'
        }`}
        {...props}
      />
      {error && <span className="text-xs text-[#B91C1C]">{error}</span>}
      {!error && helperText && <span className="text-xs text-[#667085]">{helperText}</span>}
    </div>
  );
}

export function Select({ label, error, id, children, className = '', ...props }) {
  const selectId = id || props.name;
  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      {label && (
        <label htmlFor={selectId} className="text-sm font-medium text-[#1D2939]">
          {label}
        </label>
      )}
      <select
        id={selectId}
        className={`w-full min-h-[42px] px-3.5 py-2 text-sm bg-white border rounded-lg text-[#1D2939] transition-colors focus:outline-none focus:ring-2 focus:ring-[#1769AA]/20 ${
          error
            ? 'border-[#B91C1C] focus:border-[#B91C1C]'
            : 'border-[#E4EAF1] focus:border-[#1769AA]'
        }`}
        {...props}
      >
        {children}
      </select>
      {error && <span className="text-xs text-[#B91C1C]">{error}</span>}
    </div>
  );
}

export function Textarea({ label, error, id, rows = 3, className = '', ...props }) {
  const textareaId = id || props.name;
  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      {label && (
        <label htmlFor={textareaId} className="text-sm font-medium text-[#1D2939]">
          {label}
        </label>
      )}
      <textarea
        id={textareaId}
        rows={rows}
        className={`w-full px-3.5 py-2.5 text-sm bg-white border rounded-lg text-[#1D2939] placeholder-[#667085]/70 transition-colors focus:outline-none focus:ring-2 focus:ring-[#1769AA]/20 ${
          error
            ? 'border-[#B91C1C] focus:border-[#B91C1C]'
            : 'border-[#E4EAF1] focus:border-[#1769AA]'
        }`}
        {...props}
      />
      {error && <span className="text-xs text-[#B91C1C]">{error}</span>}
    </div>
  );
}
