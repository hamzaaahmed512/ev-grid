import Link from 'next/link';
import PublicSiteHeader from '@/components/PublicSiteHeader';
import {MapPin} from 'lucide-react';
export default function NotFound(){return <><PublicSiteHeader/><main id="public-content" className="container standalone-page"><section className="ui-empty ui-route-state"><span><MapPin size={29}/></span><p className="eyebrow">404 · PAGE NOT FOUND</p><h1>Let’s get you back on track.</h1><p>This page may have moved, or the address may be incomplete. There’s plenty more to explore.</p><div className="inline-actions"><Link className="btn btn-primary" href="/">Back to EV Grid</Link><Link className="btn btn-outline" href="/?section=Find%20Chargers">Find a charger</Link></div></section></main></>;}
