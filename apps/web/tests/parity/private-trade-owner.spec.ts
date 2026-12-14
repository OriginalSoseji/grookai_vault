import {test,expect,type Page} from "@playwright/test";

async function a(page:Page){await page.goto("/visual-fixtures/private-trade-owner");await page.getByRole("checkbox").first().check();await page.getByRole("button",{name:"Trade workspace",exact:true}).click();await page.getByLabel("Agreed value \u00b7 USD",{exact:true}).fill("81.23");await page.getByRole("combobox",{name:"Cash",exact:true}).selectOption("received");await page.getByLabel("Cash amount \u00b7 USD").fill("27.89");}

async function switchB(page:Page){await page.getByRole("button",{name:"Owner B",exact:true}).evaluate((el:HTMLElement)=>el.click());}

test("fresh owner has no prior owner's unsaved cash or selected copies",async({page})=>{await a(page);await switchB(page);await page.getByRole("button",{name:"Trade workspace",exact:true}).click();await expect(page.getByRole("combobox",{name:"Cash",exact:true})).toHaveValue("none");await page.getByRole("button",{name:"Select copies",exact:true}).click();await expect(page.getByRole("checkbox").first()).not.toBeChecked();});

test("saving a fresh owner's draft cannot copy the previous private draft",async({page})=>{await a(page);await switchB(page);await page.getByRole("button",{name:"Trade workspace",exact:true}).click();await page.getByRole("button",{name:"Save trade draft",exact:true}).click();const draft=await page.evaluate(()=>JSON.parse(localStorage.getItem("collector_trade_v1:owner-b")!));expect(draft.selected).toEqual([]);expect(draft.agreed).toEqual({});expect(draft.cash).toBe("");expect(draft.cashDirection).toBe("none");});

test("corrupt next-owner storage does not retain previous private fields",async({page})=>{await a(page);await page.evaluate(()=>localStorage.setItem("collector_trade_v1:owner-b","{"));await switchB(page);await page.getByRole("button",{name:"Trade workspace",exact:true}).click();await expect(page.getByRole("combobox",{name:"Cash",exact:true})).toHaveValue("none");await expect(page.getByRole("status").filter({hasText:"The local draft could not be restored."}).first()).toBeVisible();});

test("same-owner row refresh preserves unsaved agreed values and cash",async({page})=>{await a(page);await page.getByRole("button",{name:"Refresh same owner",exact:true}).click();await expect(page.getByLabel("Agreed value \u00b7 USD",{exact:true})).toHaveValue("81.23");await expect(page.getByLabel("Cash amount \u00b7 USD")).toHaveValue("27.89");});

test("switching owner closes prior private outcome dialog",async({page})=>{await a(page);await page.getByRole("button",{name:"Sold / Traded",exact:true}).click();await expect(page.getByRole("dialog")).toBeVisible();await switchB(page);await expect(page.getByRole("dialog")).not.toBeVisible();});

test("saved owner draft is preserved and restored without copying into another owner",async({page})=>{await a(page);await page.getByRole("button",{name:"Save trade draft",exact:true}).click();const original=await page.evaluate(()=>localStorage.getItem("collector_trade_v1:owner-a"));await switchB(page);await page.getByRole("button",{name:"Owner A",exact:true}).click();await page.getByRole("button",{name:"Trade workspace",exact:true}).click();await expect(page.getByLabel("Agreed value \u00b7 USD",{exact:true})).toHaveValue("81.23");expect(await page.evaluate(()=>localStorage.getItem("collector_trade_v1:owner-a"))).toBe(original);expect(await page.evaluate(()=>localStorage.getItem("collector_trade_v1:owner-b"))).toBeNull();});

