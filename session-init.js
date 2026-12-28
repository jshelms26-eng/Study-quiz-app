// Account-scoped browser storage. Never adopt old unowned data.
  window.estudiosoAccount = function () {
    try {
      const s = JSON.parse(sessionStorage.getItem("estudioso.session") || "null");
      if (!s?.idToken || !(s.expires > Date.now())) return null;
      const part = s.idToken.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
      const claims = JSON.parse(atob(part.padEnd(Math.ceil(part.length / 4) * 4, "=")));
      if (claims.iss !== "https://cognito-idp.us-east-2.amazonaws.com/us-east-2_cdV52773x" ||
          claims.aud !== "3rnfhleib6217ns4gdoit1edb1" || claims.token_use !== "id" ||
          !(claims.exp * 1000 > Date.now()) || typeof claims.sub !== "string" || !claims.sub) return null;
      return claims.sub;
    } catch (_) { return null; }
  };
  window.estudiosoStorageKey = function (base) {
    const sub = window.estudiosoAccount();
    return sub ? base + ":" + sub : null;
  };
  if (!window.estudiosoAccount()) document.documentElement.classList.add("estudioso-signed-out");
  window.addEventListener("pageshow", function (event) {
    if (event.persisted) location.reload();
  });
