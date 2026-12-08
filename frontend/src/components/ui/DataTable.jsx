export function DataTable({ columns, data, rowKey = '_id', emptyComponent }) {
  if (!data || data.length === 0) {
    return emptyComponent || null;
  }

  return (
    <div className="bg-white border border-[#E4EAF1] rounded-xl overflow-hidden">
      {/* Desktop Table */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-start border-collapse">
          <thead>
            <tr className="bg-[#F5F8FC] border-b border-[#E4EAF1]">
              {columns.map((col) => (
                <th
                  key={col.key}
                  className={`px-4 py-3 text-xs font-semibold text-[#667085] whitespace-nowrap ${
                    col.align === 'end' ? 'text-end' : 'text-start'
                  }`}
                >
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E4EAF1]">
            {data.map((row) => (
              <tr key={row[rowKey]} className="hover:bg-[#F5F8FC]/60 transition-colors">
                {columns.map((col) => (
                  <td
                    key={col.key}
                    className={`px-4 py-3.5 text-sm text-[#1D2939] align-middle ${
                      col.align === 'end' ? 'text-end' : 'text-start'
                    }`}
                  >
                    {col.render ? col.render(row) : row[col.key]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile Stacked View without hiding actions */}
      <div className="md:hidden divide-y divide-[#E4EAF1]">
        {data.map((row) => (
          <div key={row[rowKey]} className="p-4 space-y-2.5">
            {columns.map((col) => (
              <div key={col.key} className="flex items-start justify-between gap-3">
                <span className="text-xs font-medium text-[#667085] shrink-0">{col.label}</span>
                <div className="text-sm text-[#1D2939] text-end">
                  {col.render ? col.render(row) : row[col.key]}
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
