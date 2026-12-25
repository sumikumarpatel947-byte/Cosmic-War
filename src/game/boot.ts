export const bootState = {
  startRequested: false,
};

export const qaMode =
  import.meta.env.DEV &&
  new URLSearchParams(window.location.search).has('qa');
