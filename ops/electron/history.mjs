const form=document.querySelector('form'),fields=form.elements,notice=document.querySelector('#notice');
const button=form.querySelector('[type=submit]');let original,saving=false;
const cancel=document.querySelector('#cancel');
function render() {
  const enabled=fields.enabled.checked,days=Number(fields.days.value);
  fields.enabled.disabled=saving||!original;
  fields.days.disabled=!enabled||fields.enabled.disabled;
  cancel.disabled=saving;
  button.disabled=saving||!original||(enabled===original.enabled&&days===original.days);
  document.querySelector('#history-note').textContent=enabled
    ? '保存日志时，保留修改前的内容，方便日后恢复。'
    : '关闭后不再新增版本。已有版本仍可查看和恢复。';
  document.querySelector('#period-note').textContent=!enabled
    ? '重新开启后，保留期限才会生效。'
    : days ? '下次保存同一月份的日志时，会清理该月的过期版本。' : '不自动清理历史版本。';
}
form.oninput=render;form.onchange=render;
cancel.onclick=()=>window.historySettings.cancel();
try{const value=await window.historySettings.read();fields.enabled.checked=value.enabled;fields.days.value=String(value.days);original=value;render();}catch{notice.textContent='无法读取历史版本设置，请关闭后重试。';}
form.onsubmit=async event=>{event.preventDefault();if(button.disabled)return;saving=true;render();try{await window.historySettings.save({enabled:fields.enabled.checked,days:Number(fields.days.value)});}catch{notice.textContent='未能保存设置，请关闭窗口后重试。';saving=false;render();}};
