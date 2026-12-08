export function Card({ children, className = '', padding = 'p-5', ...props }) {
  return (
    <div
      className={`bg-white border border-[#E4EAF1] rounded-xl ${padding} ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}
