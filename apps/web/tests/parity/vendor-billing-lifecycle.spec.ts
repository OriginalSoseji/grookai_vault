import{test,expect,type Page,type Route}from'@playwright/test';
const endpoint='**/api/vendor-billing/owner';
const path='/visual-fixtures/vendor-billing-lifecycle';
const enabled={enabled:true,checkoutEnabled:true,environment:'test',subscriptionStatus:'none',hasSubscription:false,canManagePayment:true,appAvailable:true,webAvailable:true,access:{store_app:false,store_web:false}};
const disabled={enabled:false,checkoutEnabled:false,environment:null};
async function consumedMarker(page:Page){
 await page.addInitScript(()=>{
  const state=window as unknown as{__billingConsumed:string[]};state.__billingConsumed=[];
  const original=window.fetch;
  window.fetch=async(...args)=>{
   const response=await original(...args);const input=args[0];const target=typeof input==='string'?input:input instanceof URL?input.href:input.url;
   if(target.includes('/api/vendor-billing/owner')){
    const method=args[1]?.method??(input instanceof Request?input.method:'GET');let action=method;
    if(method==='POST')try{action=JSON.parse(String(args[1]?.body)).action;}catch{}
    const json=response.json.bind(response);response.json=async()=>{const value=await json();setTimeout(()=>state.__billingConsumed.push(action),0);return value;};
   }
   return response;
  };
 });
}
async function noRequest(promise:Promise<unknown>){return promise.then(()=>false,error=>{if(error?.name==='TimeoutError')return true;throw error;});}
test('obsolete return read cannot start payment refresh after current billing is disabled',async({page})=>{
 let first:Route|undefined,gets=0,posts=0;
 await page.route(endpoint,async route=>{
  if(route.request().method()==='POST'){posts++;await route.fulfill({json:{status:disabled}});return;}
  gets++;if(gets===1){first=route;return;}await route.fulfill({json:disabled});
 });
 await consumedMarker(page);await page.goto(path+'?checkout=returned');
 await expect.poll(()=>Boolean(first)).toBe(true);
 await page.getByRole('button',{name:'Leave workspace fixture',exact:true}).click();
 await page.getByRole('button',{name:'Open workspace fixture',exact:true}).click();
 await expect.poll(()=>gets).toBeGreaterThanOrEqual(2);await expect(page.getByRole('heading',{name:'Subscriptions are not available yet'})).toBeVisible();
 const forbidden=noRequest(page.waitForRequest(r=>r.url().includes('/api/vendor-billing/owner')&&r.method()==='POST',{timeout:1500}));
 await first!.fulfill({json:enabled});expect(await forbidden).toBe(true);expect(posts).toBe(0);
});
test('current returned checkout performs one verification and shows only returned status',async({page})=>{
 let posts=0;await page.route(endpoint,async route=>{
  if(route.request().method()==='GET'){await route.fulfill({json:enabled});return;}
  posts++;expect(route.request().postDataJSON()).toEqual({action:'refresh'});
  await route.fulfill({json:{status:{...enabled,subscriptionStatus:'active',hasSubscription:true,plan:'store_app',access:{store_app:true,store_web:false}}}});
 });
 await page.goto(path+'?checkout=returned');await expect(page.getByText('Subscription status refreshed.',{exact:true})).toBeVisible();
 await expect(page.getByText('Status: active.',{exact:true})).toBeVisible();expect(posts).toBe(1);
});
test('disabled billing offers no checkout or payment operation',async({page})=>{
 let posts=0;await page.route(endpoint,async route=>{if(route.request().method()==='POST')posts++;await route.fulfill({json:disabled});});
 await page.goto(path+'?checkout=returned');await expect(page.getByRole('heading',{name:'Subscriptions are not available yet'})).toBeVisible();
 await expect(page.getByRole('button',{name:'Choose App store',exact:true})).toHaveCount(0);expect(posts).toBe(0);
});
test('recovery hold blocks a second checkout while existing billing management remains available',async({page})=>{
 await page.route(endpoint,route=>route.fulfill({json:{...enabled,recoveryRequired:true}}));await page.goto(path);
 await expect(page.getByRole('button',{name:'Choose App store',exact:true})).toBeDisabled();
 await expect(page.getByRole('button',{name:'Choose App + web store',exact:true})).toBeDisabled();
 await expect(page.getByRole('button',{name:'Manage billing & receipts',exact:true})).toBeEnabled();
});
for(const action of ['checkout','portal','refresh']as const){
 test(`late ${action} response has no navigation or fallback read after leaving billing`,async({page})=>{
  let pending:Route|undefined;await consumedMarker(page);
  await page.route('https://checkout.stripe.com/**',route=>route.abort('blockedbyclient'));
  await page.route('https://billing.stripe.com/**',route=>route.abort('blockedbyclient'));
  await page.route(endpoint,async route=>{
   if(route.request().method()==='GET'){await route.fulfill({json:action==='portal'?{...enabled,hasSubscription:true,subscriptionStatus:'active'}:enabled});return;}
   expect(route.request().postDataJSON().action).toBe(action);pending=route;
  });
  await page.goto(path);const button=action==='checkout'?'Choose App store':action==='portal'?'Manage billing & receipts':'Check payment';
  await page.getByRole('button',{name:button,exact:true}).click();await expect.poll(()=>Boolean(pending)).toBe(true);
  await page.getByRole('button',{name:'Leave workspace fixture',exact:true}).click();await expect(page.getByRole('heading',{name:'Store subscription'})).toHaveCount(0);
  const forbidden=noRequest(page.waitForRequest(r=>action==='refresh'?r.url().includes('/api/vendor-billing/owner')&&r.method()==='GET':r.url().startsWith('https://'+(action==='checkout'?'checkout':'billing')+'.stripe.com/'),{timeout:1500}));
  await pending!.fulfill({json:action==='refresh'?{state:'pending'}:{url:action==='checkout'?'https://checkout.stripe.com/c/pay/cs_test_qualification_only':'https://billing.stripe.com/p/session/qualification_only'}});
  expect(await forbidden).toBe(true);
  await page.waitForFunction(value=>(window as unknown as{__billingConsumed:string[]}).__billingConsumed.includes(value),action);
 await expect(page.getByText('Workspace fixture closed.',{exact:true})).toBeVisible();
 });
}
test('unexpected billing destinations remain refused',async({page})=>{
 await page.route(endpoint,route=>route.fulfill({json:route.request().method()==='GET'?enabled:{url:'https://billing-qualification.invalid/forbidden'}}));
 await page.goto(path);await page.getByRole('button',{name:'Choose App store',exact:true}).click();
 await expect(page.getByRole('alert').filter({hasText:'Unexpected billing destination.'})).toHaveText('Unexpected billing destination.');
});
