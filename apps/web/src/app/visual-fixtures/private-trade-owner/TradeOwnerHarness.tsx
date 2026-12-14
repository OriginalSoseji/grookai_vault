"use client";
import {useState} from "react";
import CollectorWorkspace from "@/components/vault/CollectorWorkspace";
import {refinementFixtureItems} from "@/components/visualParity/CollectorRefinementFixture";
export default function TradeOwnerHarness(){
 const [owner,setOwner]=useState("owner-a");const [version,setVersion]=useState(0);
 const items=refinementFixtureItems.slice(0,1).map(card=>({...card,id:owner+"-row",copy_items:card.copy_items.map(copy=>({...copy,instance_id:owner+"-copy",gv_vi_id:owner+"-GVVI"}))}));
 return <><p>Local owner-prop lifecycle adapter only. No real Auth or provider acceptance.</p><p>Revision {version}</p>
 <button onClick={()=>setOwner("owner-a")}>Owner A</button><button onClick={()=>setOwner("owner-b")}>Owner B</button><button onClick={()=>setVersion(v=>v+1)}>Refresh same owner</button>
 <CollectorWorkspace items={items} ownerId={owner}/></>;
}
