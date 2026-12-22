interface ProductInfoItem {
  label: string
  value: string | number
}

interface ProductInfoGridProps {
  items: ProductInfoItem[]
}

export function ProductInfoGrid({ items }: ProductInfoGridProps) {
  return (
    <div className="space-y-2">
      {items.map((item, index) => (
        <div key={index} className="flex items-center justify-between">
          <span className="text-[12px] text-[var(--ink-soft)]">{item.label}</span>
          <span className="text-[12px] font-medium text-[var(--ink)]">{item.value}</span>
        </div>
      ))}
    </div>
  )
}
