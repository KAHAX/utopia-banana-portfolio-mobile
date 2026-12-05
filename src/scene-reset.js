// Replay the intro in the resident scene; keep loaded models and GPU resources.
export function wireSceneReset(resetScene){
  const button=document.querySelector('#scene-reset');
  if(!button)return;
  button.disabled=false;
  let resetting=false;
  button.addEventListener('click',()=>{
    if(resetting)return;
    resetting=true;button.disabled=true;button.classList.add('resetting');
    document.body.classList.add('scene-resetting');
    const dots=[...button.querySelectorAll('circle')];
    let step=0;
    const flash=()=>{
      for(const dot of dots)dot.classList.remove('reset-dot');
      const shuffled=[...dots];
      for(let i=shuffled.length-1;i>0;i--){
        const j=Math.floor(Math.random()*(i+1));
        [shuffled[i],shuffled[j]]=[shuffled[j],shuffled[i]];
      }
      shuffled.slice(0,3+Math.floor(Math.random()*6)).forEach(dot=>dot.classList.add('reset-dot'));
      if(++step<8)setTimeout(flash,85);
      else setTimeout(()=>{
        try { resetScene(); }
        finally {
          for(const dot of dots)dot.classList.remove('reset-dot');
          button.classList.remove('resetting');button.disabled=false;resetting=false;
          document.body.classList.remove('scene-resetting');
        }
      },85);
    };
    flash();
  });
}
