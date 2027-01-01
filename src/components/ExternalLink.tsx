import { t } from '../../shared/i18n';
import React from 'react';
import { ExternalLink as ExternalLinkIcon } from 'lucide-react';

interface ExternalLinkProps {
  href: string;
  children: React.ReactNode;
  showIcon?: boolean;
}

export const ExternalLink: React.FC<ExternalLinkProps> = ({
  href,
  children,
  showIcon = true,
}) => (
  <a
    href={href}
    target="_blank"
    rel="noopener noreferrer"
    className="docs-link"
    title={t`Buka ${href} di browser`}
    onClick={(e) => {
      if (window.filedeck) {
        e.preventDefault();
        void window.filedeck.openExternalUrl(href);
      }
    }}
  >
    <span>{children}</span>
    {showIcon && <ExternalLinkIcon size={12} strokeWidth={1.7} aria-hidden="true" />}
  </a>
);
