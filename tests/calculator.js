(async function () {
  const results = [];
  const report = message => {
    results.push(message);
    document.querySelector("#results").textContent = JSON.stringify(results);
  };
  function equal(actual, expected) {
    if (actual !== expected) throw Error("Expected " + expected + ", got " + actual);
  }
  async function check(name, run) {
    await run();
    report("PASS " + name);
  }
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  async function until(predicate) {
    for (let i = 0; i < 200; i++) {
      if (predicate()) return;
      await wait(25);
    }
    throw Error("Timed out waiting for " + predicate);
  }
  try {
    localStorage.setItem("p2s_lang", "ru");
    const frame = document.createElement("iframe");
    frame.src = "../index.html#calc";
    document.body.append(frame);
    const win = frame.contentWindow;
    const get = id => win.document.getElementById(id);
    await until(() => get("page-calc") && !get("page-calc").hidden);
    const {parseHours, calcPlan, calcItem} = win.testCalc;
    for (const [input, minutes] of [["2:30",150],["2,5",150],["2.5",150],["49:15",2955],["",0],["-1",0]]) {
      await check("parse hours " + JSON.stringify(input), () => equal(parseHours(input), minutes));
    }
    const part = {id:"part", qty:2, hours:1.25, filaments:[{materialId:"pla",grams:50},{materialId:"abs",grams:10}]};
    const item = {parts:[part],extra:5,draftProtos:[]};
    await check("material, time and printer charges for two parts", () => {
      const c = calcPlan(item);
      equal(c.grams,120); equal(c.hours,2.5); equal(c.plastic,124);
      equal(c.power,2.1); equal(c.maintenance,7.5); equal(c.depreciation,76.99);
      equal(c.total.toFixed(2),"215.59");
    });
    await check("prototype costs stay separate", () => {
      const c = calcItem({...item,draftProtos:[{materialId:"pla",grams:10,hours:0}]});
      equal(c.proto.total,10); equal(c.dev,c.total+10); equal(c.total.toFixed(2),"215.59");
    });
    await check("zero-cost print", () => equal(calcPlan({parts:[],extra:0}).total,0));
    const type = (el,value,event="input") => {
      el.value=value; el.dispatchEvent(new win.Event(event,{bubbles:true}));
    };
    const hours = get("hours").closest(".tin");
    await check("pasted time updates cost and separate minute field", () => {
      type(hours.querySelector(".tin-h"),"2:30","change");
      equal(get("hours").value,"2.5"); equal(hours.querySelector(".tin-m").value,"30");
      equal(get("total").textContent.replace(/[^\d,]/g,""),"186,59");
    });
    await check("slider is optional and exact input can exceed its range", () => {
      const picker=hours.querySelector("details");
      equal(picker.open,false);
      type(hours.querySelector(".tin-h"),"49:15","change");
      equal(get("hours").value,"49.25");
      picker.open=true;
      type(hours.querySelector(".tin-r"),"150");
      equal(get("hours").value,"2.5");
      equal(hours.querySelector(".tin-h").value,"2");
      equal(hours.querySelector(".tin-m").value,"30");
      picker.open=false;
    });
    await check("empty dashboard offers a single log action and calculator access", async () => {
      win.location.hash="home";
      await until(() => !get("page-home").hidden);
      equal(get("qaPrint").hidden,true);
      equal(get("dashEmpty").querySelectorAll("button").length,1);
      let askedToCreate=false;
      win.confirm=()=>{askedToCreate=true;return false};
      get("dashEmpty").querySelector("button").click(); equal(askedToCreate,true);
      get("qaCalc").click();
      await until(() => !get("page-calc").hidden);
    });
    await check("save form opens under the result and validates the name", async () => {
      equal(get("calcSave").parentElement.classList.contains("result-panel"),true);
      get("calcSave").querySelector("summary").click();
      await until(() => win.document.activeElement===get("name"));
      type(get("name"),"   "); get("save").click();
      equal(get("name").validity.valueMissing,true);
      equal(get("catCards").querySelectorAll(".icard").length,0);
    });
    await check("save creates a named catalog item", () => {
      type(get("name"),"Test bracket"); get("save").click();
      equal(get("catCards").querySelector(".ttl").textContent,"Test bracket");
    });
    await check("saved item opens from confirmation and survives reload", async () => {
      equal(get("calcSave").open,false); equal(get("calcSaved").hidden,false);
      equal(get("hours").value,"2.5");
      get("calcSavedLink").click();
      await until(() => !get("page-item").hidden && get("itTitle").textContent==="Test bracket");
      const loaded=new Promise(resolve => frame.addEventListener("load",resolve,{once:true}));
      win.location.reload(); await loaded;
      await until(() => get("itTitle")?.textContent==="Test bracket");
    });
    await check("prototype save restores dashboard actions even for empty periods", async () => {
      win.location.hash="calc";
      await until(() => !get("page-calc").hidden);
      get("cProtoAdd").click();
      type(get("cProtos").querySelector('[data-cpf="grams"]'),"15");
      get("calcSave").open=true;
      type(get("name"),"Prototype test"); get("save").click();
      win.location.hash="home";
      await until(() => !get("page-home").hidden);
      equal(get("qaPrint").hidden,false); equal(get("dashEmpty").hidden,true);
      get("dPrev").click();
      equal(get("dashEmpty").hidden,false); equal(get("qaPrint").hidden,false);
      equal(get("dashEmpty").querySelectorAll("button").length,0);
    });
    await check("reset clears the draft and saved confirmation", async () => {
      win.location.hash="calc"; await until(() => !get("page-calc").hidden);
      get("clear").click();
      equal(get("calcSaved").hidden,true); equal(get("calcSave").open,false);
      equal(get("hours").value,"4"); equal(get("grams").value,"100");
      equal(get("cProtos").querySelectorAll(".protorow").length,0);
    });
    await check("calculator controls fit at mobile and desktop widths", async () => {
      for(const width of [375,1280]){
        frame.width=width; frame.height=850;
        get("calcSave").open=true;
        for(const el of [get("calcSave").querySelector("summary"),get("name"),get("save"),get("clear")]){
          const rect=el.getBoundingClientRect();
          equal(rect.width>0 && rect.left>=0 && rect.right<=win.document.documentElement.clientWidth,true);
        }
      }
    });
    await check("English save confirmation and slider disclosure", async () => {
      win.localStorage.setItem("p2s_lang","en");
      const loaded=new Promise(resolve => frame.addEventListener("load",resolve,{once:true}));
      win.location.reload(); await loaded;
      await until(() => get("page-calc") && !get("page-calc").hidden);
      equal(get("calcSave").querySelector("summary").textContent,"Save as item");
      equal(get("calcSavedLink").textContent,"Open item");
      equal(win.document.querySelector(".time-picker summary").textContent,"Adjust with slider");
      equal(get("calcSaved").textContent.includes("Item saved"),true);
    });
    report("PASS suite complete");
  } catch (error) { report("FAIL " + error.stack); }
})();
