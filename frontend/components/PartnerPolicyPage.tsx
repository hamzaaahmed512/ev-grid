import Link from 'next/link';
import { ArrowLeft, ArrowRight, ShieldCheck } from 'lucide-react';
import PublicSiteHeader from './PublicSiteHeader';
import { partnerPolicies, currentPartnerPolicyVersion } from '@/lib/partner-policy';

export default function PartnerPolicyPage({ version = currentPartnerPolicyVersion }: { version?: string }) {
  const policy = partnerPolicies[version];
  const effectiveLabel = new Date(policy.effectiveDate+'T00:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
  const configuredEmail=process.env.PARTNER_SUPPORT_EMAIL||'';
  const supportEmail=/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(configuredEmail)?configuredEmail:null;
  return <><PublicSiteHeader /><main id="public-content" tabIndex={-1} className="partner-shell policy-shell">
    <Link className="back-link policy-back" href="/become-a-partner"><ArrowLeft size={16} /> Partner information</Link>
    <header className="partner-form-header policy-header"><span className="partner-kicker"><ShieldCheck size={16} /> CLEAR EXPECTATIONS, SHARED RESPONSIBILITY</span><h1>EV Grid Partner Policy</h1><p>General terms for charging hosts and station owners, with safety, fair pricing and privacy at the center.</p><div className="policy-meta"><span>Effective <time dateTime={policy.effectiveDate}>{effectiveLabel}</time></span><span>Version {policy.version}</span></div></header>
    <div className="policy-layout"><nav className="policy-toc" aria-label="Partner policy sections"><strong>In this policy</strong>{policy.sections.map(section => <a key={section.id} href={`#${section.id}`}>{section.title}</a>)}<a href="#contact">Contact & questions</a></nav>
      <article className="partner-panel policy-article"><p className="policy-intro">One account can support your driver activity and approved partner roles. Review these conditions before submitting an application. Verifying your account does not automatically accept this policy or grant partner access.</p>{policy.sections.map((section, index) => <section id={section.id} key={section.id} className="policy-section"><h2><span>{String(index + 1).padStart(2, '0')}</span>{section.title}</h2>{section.paragraphs.map(paragraph => <p key={paragraph}>{paragraph}</p>)}</section>)}
      <section id="contact" className="policy-section"><h2><span>08</span>Contact & questions</h2><p>Use the support contact shown on your application status page for policy questions, privacy requests or a request to review a partner decision. Include your application or booking reference where relevant, and share sensitive evidence only through an appropriate private channel.</p><div className="inline-actions"><Link href="/application-status" className="btn btn-outline">Application status & support <ArrowRight size={16} /></Link>{supportEmail&&<a className="btn btn-outline" href={`mailto:${supportEmail}?subject=EV%20Grid%20partner%20policy`}>Email partner support</a>}<Link href="/become-a-partner" className="btn btn-primary">Become a Collaborator <ArrowRight size={16} /></Link></div></section>
      </article>
    </div>
  </main></>;
}
