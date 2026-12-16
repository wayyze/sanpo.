/* Pure reconciliation rules. No network or DOM dependencies. */
(function(root){
  'use strict';
  function canonical(value){
    if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';
    if(value&&typeof value==='object')return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+canonical(value[k])).join(',')+'}';
    return JSON.stringify(value);
  }
  function decide({local,remote,base,revision,remoteRevision,pristine}){
    if(remote===null)return revision===null?'push':'conflict';
    if(local===remote)return 'clean';
    if(pristine)return 'pull';
    if(base!==null&&local===base)return 'pull';
    if(revision!==null&&revision===remoteRevision&&(base===null||remote===base))return 'push';
    return 'conflict';
  }
  const api={canonical,decide};
  if(typeof module==='object'&&module.exports)module.exports=api;else root.SanpoSyncCore=api;
})(globalThis);
