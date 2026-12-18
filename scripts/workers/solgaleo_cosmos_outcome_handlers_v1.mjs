import {runSolgaleoCosmosExecutionV1} from '../../backend/catalog/solgaleo_cosmos_execution_v1.mjs';

// The profile is registered in source for qualification. No production item
// builder is admitted, and every hosted stage refuses before a connection.
export function createSolgaleoCosmosOutcomeHandlersV1(){
 return {verify_solgaleo_cosmos_v1:()=>runSolgaleoCosmosExecutionV1(),rollback_solgaleo_cosmos_v1:()=>runSolgaleoCosmosExecutionV1(),apply_solgaleo_cosmos_v1:()=>runSolgaleoCosmosExecutionV1()};
}
