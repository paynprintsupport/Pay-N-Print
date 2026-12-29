// Parse server-only credentials locally. Status codes never include any credential value.
export function inspectCredential(raw,projectId,expectedEmail){
  if(!raw)return {state:'missing'};
  let credential;
  try{
    credential=JSON.parse(raw);
    // Some dashboard paste workflows add an outer JSON string; accept that wrapper only if the inner object is valid.
    if(typeof credential==='string')credential=JSON.parse(credential);
  }catch{return {state:'invalid_json'};}
  if(!credential||typeof credential!=='object'||Array.isArray(credential))return {state:'not_object'};
  if(typeof credential.project_id!=='string'||!credential.project_id)return {state:'missing_project_id'};
  if(credential.project_id!==projectId)return {state:'wrong_project'};
  if(credential.type!=='service_account'||typeof credential.client_email!=='string'||typeof credential.private_key!=='string'||!credential.private_key.includes('-----BEGIN PRIVATE KEY-----'))return {state:'incomplete_service_account'};
  if(expectedEmail&&credential.client_email!==expectedEmail)return {state:'unexpected_account'};
  return {state:'configured',credential};
}
