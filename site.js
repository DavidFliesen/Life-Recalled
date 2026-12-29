const appOrigin = "https://life-recalled.dfliesen.workers.dev";
const button=document.getElementById('open')
if(appOrigin==='https://liferecalled.arteziq.com'||/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev\/?$/i.test(appOrigin)){
 button.href=appOrigin
 button.hidden=false
 document.getElementById('setup').hidden=true
}
