import { useQuery } from '@tanstack/react-query';
import type { ReactElement, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { PRODUCT_NAME } from '@uptimo/shared/product';
import { getBrand } from '../../../api.js';
import './auth.css';

/** The company at the top of the card: its logo from Settings, else its first letter on the accent tile. */
function Brand(): ReactElement {
  const { t } = useTranslation();
  const brand = useQuery({ queryKey: ['brand'], queryFn: getBrand }).data;
  const company = brand?.company ?? '';
  return (
    <div className="v2-auth-brand">
      {brand?.logo ? (
        <img className="v2-auth-logo" src={brand.logo} alt="" />
      ) : (
        <span className="v2-auth-tile" aria-hidden="true">
          {company.slice(0, 1)}
        </span>
      )}
      <span className="v2-auth-names">
        <span className="v2-auth-company">{company}</span>
        <span className="v2-auth-desk">{t('signin.desk')}</span>
      </span>
    </div>
  );
}

/**
 * The frame every S19 step sits in (sign in, who is using this phone, change password): the company, the step's
 * title, its content, and the product mark under the card.
 */
export function AuthFrame({
  title,
  step,
  children,
}: {
  title: string;
  /** A quiet line under the title, such as "Step 2 of 2". */
  step?: string;
  children: ReactNode;
}): ReactElement {
  return (
    <div className="v2-auth">
      <main className="v2-auth-card">
        <Brand />
        <div>
          <h1 className="v2-auth-title">{title}</h1>
          {step ? <p className="v2-auth-desk">{step}</p> : null}
        </div>
        {children}
      </main>
      <p className="v2-auth-foot">
        <img src="/icon-192.png" alt="" />
        {PRODUCT_NAME}
      </p>
    </div>
  );
}
