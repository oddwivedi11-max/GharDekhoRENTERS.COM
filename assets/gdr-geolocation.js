/* GharDekho shared browser geolocation resolver.
 * Uses the device's native location provider only; no paid location API.
 * A failed first fix is retried once with the alternate accuracy mode.
 */
(function () {
  "use strict";
  if (window.GDRGeolocation) return;

  function makeError(code, message, original) {
    const error = new Error(message);
    error.code = code;
    if (original) error.originalError = original;
    return error;
  }

  function isValidPosition(position) {
    const coords = position && position.coords;
    const lat = Number(coords && coords.latitude);
    const lng = Number(coords && coords.longitude);
    return Number.isFinite(lat) && Number.isFinite(lng) &&
      lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
  }

  function getErrorMessage(error, fallback) {
    const code = Number(error && error.code);
    if (code === 1 || (error && error.name === "NotAllowedError")) {
      return "Location access is blocked for this website. Allow Location in your browser/site settings, then tap the location button again.";
    }
    if (code === 3 || (error && error.name === "TimeoutError")) {
      return "Your device took too long to share its location. Keep Location Services on, move near a window or outdoors, and retry. You can also search your area manually.";
    }
    if (code === 2 || (error && error.name === "PositionUnavailableError")) {
      return "Your device cannot determine a location right now. Check device Location Services and browser precise-location access, then retry or search your area manually.";
    }
    if (error && error.name === "SecurityError") {
      return "Location requires a secure HTTPS connection. Open GharDekho using its secure website address and retry.";
    }
    return fallback || (error && error.message) || "Location could not be read. Please retry or search your area manually.";
  }

  function getCurrentPosition(success, failure, options) {
    // Promise form: getCurrentPosition({ enableHighAccuracy: false })
    if (typeof success !== "function" && typeof failure !== "function") {
      const requestedOptions = options || success || {};
      return new Promise((resolve, reject) => getCurrentPosition(resolve, reject, requestedOptions));
    }

    const onSuccess = typeof success === "function" ? success : function () {};
    const onFailure = typeof failure === "function" ? failure : function () {};
    const requested = options || {};
    const provider = typeof navigator !== "undefined" && navigator.geolocation;

    if (!provider || typeof provider.getCurrentPosition !== "function") {
      onFailure(makeError(2, "This browser does not provide device location."));
      return null;
    }

    const preferHighAccuracy = requested.enableHighAccuracy === true;
    const suppliedTimeout = Number(requested.timeout);
    const primaryTimeout = Number.isFinite(suppliedTimeout)
      ? Math.max(12000, Math.min(25000, suppliedTimeout))
      : 16000;
    const suppliedAge = Number(requested.maximumAge);
    const primaryAge = preferHighAccuracy
      ? Math.max(30000, Number.isFinite(suppliedAge) && suppliedAge > 0 ? suppliedAge : 60000)
      : Math.max(60000, Number.isFinite(suppliedAge) && suppliedAge > 0 ? suppliedAge : 180000);

    const attempts = [
      { enableHighAccuracy: preferHighAccuracy, timeout: primaryTimeout, maximumAge: primaryAge },
      { enableHighAccuracy: !preferHighAccuracy, timeout: preferHighAccuracy ? 15000 : 18000, maximumAge: 300000 }
    ];

    let settled = false;
    const finishError = error => {
      if (settled) return;
      settled = true;
      onFailure(error || makeError(2, "The device location provider is unavailable."));
    };
    const finishSuccess = position => {
      if (settled) return;
      settled = true;
      onSuccess(position);
    };

    function attempt(index, previousError) {
      if (settled) return;
      try {
        provider.getCurrentPosition(position => {
          if (!isValidPosition(position)) {
            const invalidError = makeError(2, "The device returned invalid location coordinates.");
            if (index + 1 < attempts.length) attempt(index + 1, invalidError);
            else finishError(invalidError);
            return;
          }
          finishSuccess(position);
        }, error => {
          const code = Number(error && error.code);
          // Asking again cannot fix a permission explicitly denied by the user.
          if (code === 1 || (error && error.name === "NotAllowedError")) {
            finishError(error);
            return;
          }
          if (index + 1 < attempts.length) attempt(index + 1, error || previousError);
          else finishError(error || previousError);
        }, attempts[index]);
      } catch (error) {
        const code = Number(error && error.code);
        if (code === 1 || (error && error.name === "NotAllowedError")) finishError(error);
        else if (index + 1 < attempts.length) attempt(index + 1, error || previousError);
        else finishError(error || previousError);
      }
    }

    attempt(0, null);
    return null;
  }

  window.GDRGeolocation = Object.freeze({
    getCurrentPosition,
    getErrorMessage,
    isValidPosition
  });
})();
