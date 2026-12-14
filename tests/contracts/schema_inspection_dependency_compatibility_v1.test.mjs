import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {spawnSync} from 'node:child_process';
import test from 'node:test';
const require=createRequire(new URL('../../package.json',import.meta.url));
const {Migration,UnsafeMigrationException,PostgreSQL}=require('@pgkit/migra');
const {MigraOptions}=require('@pgkit/migra/dist/command.js');
test('schema tool retains fail-closed option defaults and explicit scope',()=>{
 assert.deepEqual(MigraOptions.parse({}),{unsafe:false,createExtensionsOnly:false,ignoreExtensionVersions:false,withPrivileges:false,forceUtf8:false});
 const input={unsafe:false,schema:'audit_fixture',excludeSchema:['excluded_fixture'],createExtensionsOnly:true,ignoreExtensionVersions:true,withPrivileges:true,forceUtf8:true};
 assert.deepEqual(MigraOptions.parse(input),input);
});
test('schema tool rejects invalid safety and schema options before execution',()=>{
 for(const value of[{unsafe:'false'},{withPrivileges:1},{schema:7},{excludeSchema:[3]},{createExtensionsOnly:'yes'}])assert.equal(MigraOptions.safeParse(value).success,false);
});
test('programmatic migration output and destructive SQL refusal remain intact',()=>{
 const migration=new Migration();assert.equal(migration.sql,'');migration.add_sql('CREATE TABLE synthetic_fixture(id int);');assert.equal(migration.sql,'CREATE TABLE synthetic_fixture(id int);\n\n');
 migration.add_sql('DROP TABLE synthetic_fixture;');assert.throws(()=>migration.sql,UnsafeMigrationException);
});
test('empty inspector comparison needs no database and produces no changes',async()=>{
 const noDatabase={query(){throw new Error('Database access forbidden in offline compatibility test');}};
 const from=new PostgreSQL(noDatabase,'17.6'),to=new PostgreSQL(noDatabase,'17.6');
 const migration=await Migration.create(from,to,{});migration.add_all_changes(true);assert.equal(migration.sql,'');
});
test('actual migration CLI still advertises the governed options without database access',()=>{
 const child=spawnSync(process.execPath,[require.resolve('@pgkit/migra/dist/command.js'),'--help'],{encoding:'utf8',timeout:15000,windowsHide:true,env:{PATH:process.env.PATH,HOME:process.env.HOME,NO_COLOR:'1'}});
 assert.ifError(child.error);assert.equal(child.status,0,child.stderr);
 for(const option of['unsafe','schema','exclude-schema','create-extensions-only','ignore-extension-versions','with-privileges','force-utf8'])assert.ok(child.stdout.includes('--'+option)||child.stdout.includes('--'+option.replace(/-([a-z])/g,(_,c)=>c.toUpperCase())),option);
});
test('patched Zod rejects oversized constrained collections before walking elements',()=>{
 const {z}=require('zod');let parsed=0;const element=z.string().refine(()=>{parsed++;return true;});const result=z.array(element).max(2).safeParse(['one','two','three']);assert.equal(result.success,false);assert.equal(parsed,0);
});
