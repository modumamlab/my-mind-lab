(function(global){
  'use strict';
  const KEY='modumam_admin_session_v1';
  function session(){try{const value=JSON.parse(sessionStorage.getItem(KEY)||'null');return value&&value.expiresAt>Date.now()?value:null;}catch(_){return null;}}
  function headers(){const value=session();return value?{Authorization:'Bearer '+value.token}:{};}
  function endpoint(name){return ['localhost','127.0.0.1'].includes(location.hostname)?'https://modumam-lab.netlify.app/.netlify/functions/'+name:'/.netlify/functions/'+name;}
  async function login(password){const response=await fetch(endpoint('admin-session'),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password}),cache:'no-store'});const data=await response.json();if(!response.ok||!data.token)throw new Error(data.error||'로그인에 실패했습니다.');sessionStorage.setItem(KEY,JSON.stringify({token:data.token,expiresAt:data.expiresAt}));return true;}
  function logout(){sessionStorage.removeItem(KEY);sessionStorage.removeItem('modumam_admin_auth');sessionStorage.removeItem('modumam_admin_authed');}
  global.MMLAdminAuth=Object.freeze({headers,endpoint,login,logout,hasSession:()=>Boolean(session())});
})(window);
