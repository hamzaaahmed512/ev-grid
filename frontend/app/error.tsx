'use client';
import Link from 'next/link';
import {RefreshCw} from 'lucide-react';
import PublicSiteHeader from '@/components/PublicSiteHeader';
export default function ErrorPage({reset}:{error:Error&{digest?:string};reset:()=>void}){return <><PublicSiteHeader/><main id="public-content" className="container standalone-page"><section className="ui-empty ui-route-state" role="alert"><span><RefreshCw size={27}/></span><p className="eyebrow">A SMALL DETOUR</p><h1>We couldn’t open this page.</h1><p>Please try again. If the problem continues, return to the homepage and start from there.</p><div className="inline-actions"><button className="btn btn-primary" onClick={reset}>Try again</button><Link className="btn btn-outline" href="/">Back to EV Grid</Link></div></section></main></>;}
