// After deploying, replace the empty string with the public HTTPS Worker origin only.
const appOrigin = "";
const button=document.getElementById('open')
if(/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev\/?$/i.test(appOrigin)){
 button.href=appOrigin
 button.hidden=false
 document.getElementById('setup').hidden=true
}
