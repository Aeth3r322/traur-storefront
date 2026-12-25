export function displayName(value: string) {
  return value.charAt(0) + value.slice(1).toLocaleLowerCase('ru')
}

export function EmptyOrders() {
  return <div className="empty-state">
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      <path d="m3 7 9-4 9 4v10l-9 4-9-4z M3 7l9 4 9-4 M12 11v10 M7.5 5l9 4"/>
    </svg>
    <span>Заказов пока нет</span>
  </div>
}

export function PreorderBadge(){
 return <span className="preorder-label">Предзаказ</span>
}
export function Bell(){
 return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 8-3 10h18c0-2-3-3-3-10ZM10 21h4"/></svg>
}
