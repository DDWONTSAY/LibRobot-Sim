// Apply the saved appearance before the first paint, even on offline file URLs.
(()=>{
  const root=document.documentElement,key='librobot.appearance';
  function apply(value){
    root.dataset.theme=value==='dark'?'dark':'light';
    const switcher=document.getElementById('themeSwitch');
    if(switcher){
      switcher.title=root.dataset.theme==='dark'?'切换浅色外观':'切换深色外观';
      switcher.setAttribute('aria-label',switcher.title);
    }
  }
  let saved;
  try{saved=localStorage.getItem(key)}catch{}
  apply(saved);
  addEventListener('storage',event=>{if(event.key===key)apply(event.newValue)});
  addEventListener('DOMContentLoaded',()=>{
    apply(root.dataset.theme);
    document.getElementById('themeSwitch').onclick=()=>{
      apply(root.dataset.theme==='dark'?'light':'dark');
      try{localStorage.setItem(key,root.dataset.theme)}catch{}
    };
  });
})();
