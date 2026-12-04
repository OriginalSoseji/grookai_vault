import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { isLocalVisualParityFixtureMode } from "@/lib/visualParity/fixtureMode";
import TradeOwnerHarness from "./TradeOwnerHarness";
export const dynamic="force-dynamic";
export default async function Page(){
 if(!isLocalVisualParityFixtureMode()||process.env.NEXT_PUBLIC_COLLECTOR_PREVIEW_READ_ONLY!=="true")notFound();
 const host=(await headers()).get("host")??"";
 if(!/^(127[.]0[.]0[.]1|localhost)(:\d+)?$/.test(host))notFound();
 return <TradeOwnerHarness/>;
}
