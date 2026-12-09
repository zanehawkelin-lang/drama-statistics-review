(function (root) {
  'use strict';
  // Demo grants maintained by the integration team. Each method lists the sites approved for it.
  const allSites=()=>['dv','lumi','mini','prutora','dramazas','dramuzi'];
  function matrix(){
    return {
      waffo:{card:allSites(),google:allSites()},
      subotiz:{card:allSites(),apple:allSites()},
      latipay:{card:allSites()},
      antom:{card:allSites(),apple:allSites(),google:allSites()},
      paypal:{paypal:allSites()}
    };
  }
  const coverage={revision:1,environments:{live:matrix(),sandbox:matrix()}};
  if(typeof module==='object'&&module.exports)module.exports=coverage;
  else root.DramaVideoSiteCapabilities=coverage;
})(typeof window==='object'?window:globalThis);
