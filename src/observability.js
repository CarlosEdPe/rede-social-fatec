// Fixed fields only: never pass an exception message, SQL, URL/query or form data.
const events=new Set(['request_failed','login_rejected','access_denied']);
export function safeEvent(c,event,status){
  if(!events.has(event))return;
  const record={event,timestamp:new Date().toISOString(),request_id:c.requestId,status:Number(status),user_id:c.user?.id??null};
  if(c.env.LOGGER)c.env.LOGGER(record);else console.error(JSON.stringify(record));
}
