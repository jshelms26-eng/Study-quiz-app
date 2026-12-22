// Standalone Lambda-compatible review handler. No network or cloud permissions.
// HTTP/public requests are always disabled. A direct synthetic fixture invocation
// can exercise the production-compatible account migration plan.
import {planAccountBridge} from './account-bridge.mjs';
export async function handler(event) {
  if(event?.requestContext || event?.httpMethod || event?.action!=='review_fixture') {
    return {statusCode:404,headers:{'content-type':'application/json','cache-control':'no-store'},body:JSON.stringify({billingEnabled:false})};
  }
  try {return {billingEnabled:false,reviewOnly:true,result:planAccountBridge(event.fixture)};}
  catch {return {billingEnabled:false,reviewOnly:true,error:'Invalid or conflicting review fixture'};}
}
