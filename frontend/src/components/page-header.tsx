import type { ReactNode } from 'react'

type PageHeaderProps = {
  title: ReactNode
  eyebrow?: ReactNode
  description?: ReactNode
  leading?: ReactNode
  actions?: ReactNode
  className?: string
}

/** Compact page heading shared by the signed-in Visitin screens. */
export function PageHeader({ title, eyebrow, description, leading, actions, className = '' }: PageHeaderProps) {
  return (
    <section className={`page-intro page-header ${className}`.trim()}>
      <div className="page-header-main">
        {leading}
        <div className="page-header-copy">
          {eyebrow}
          <h1 className="page-header-title">{title}</h1>
          {description != null && <p className="page-header-description">{description}</p>}
        </div>
      </div>
      {actions != null && <div className="page-header-actions">{actions}</div>}
    </section>
  )
}
