import {notFound} from 'next/navigation';
import {isLocalVisualParityFixtureMode} from '@/lib/visualParity/fixtureMode';
import {collectorPreview} from '@/lib/collectorPreview';
import BillingLifecycleHarness from './BillingLifecycleHarness';
export const dynamic='force-dynamic';
export const metadata={robots:{index:false,follow:false,nocache:true},title:'Owned billing lifecycle fixture'};
export default function Page(){
 if(!isLocalVisualParityFixtureMode()||!collectorPreview)notFound();
 return <main id="main-content"><BillingLifecycleHarness/></main>;
}
