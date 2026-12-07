import type { ReactNode } from 'react';

export default function ReferralConsultationDisclosure({ children }: { children: ReactNode }) {
  return <details className="referral-consultation">
    <summary><span>見つからないときは、運営に紹介を相談する</span><span aria-hidden="true">⌄</span></summary>
    <section className="survey-form-card" aria-label="運営への紹介相談">
      {children}
    </section>
  </details>;
}
