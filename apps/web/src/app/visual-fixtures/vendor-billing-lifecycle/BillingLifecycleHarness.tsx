"use client";
import {StrictMode,useState}from'react';
import VendorBillingManager from '@/components/stores/VendorBillingManager';
export default function BillingLifecycleHarness(){
 const[visible,setVisible]=useState(true);
 return <><p>Owned local fixture. Billing responses are intercepted; no provider or account operation.</p>
 <button onClick={()=>setVisible(value=>!value)}>{visible?'Leave workspace fixture':'Open workspace fixture'}</button>
 <StrictMode>{visible?<VendorBillingManager/>:<p role="status">Workspace fixture closed.</p>}</StrictMode></>;
}
