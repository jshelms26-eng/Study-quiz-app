/* Original supplemental questions. No external API or personal-data storage. */
(() => {
  "use strict";
  const q=(topic,prompt,answer,distractors,why)=>({topic,prompt,answer,options:[answer,...distractors],why});
  const math=[];
  for(let a=2;a<=9;a++){
    const x=a+3,b=a-4,c=a*x+b;
    math.push(q("Algebra",`If ${a}x ${b<0?"− "+(-b):"+ "+b} = ${c}, what is x?`,String(x),[String(x-1),String(x+1),String(c-b)],`Subtract ${b} from both sides, then divide by ${a}: x = ${c-b}/${a} = ${x}.`));
    const x1=a,x2=a+4,y1=2*a,m=a-1,y2=y1+4*m;
    math.push(q("Algebra",`A line passes through (${x1}, ${y1}) and (${x2}, ${y2}). What is its slope?`,String(m),[String(m+1),String(m-1),String(4*m)],`Slope = change in y / change in x = ${4*m}/4 = ${m}.`));
    const r=a+2,s=a+5;
    math.push(q("Advanced math",`The expression x² − ${r+s}x + ${r*s} factors as (x − r)(x − s). What is the larger zero?`,String(s),[String(r),String(r+s),String(r*s)],`The factors are (x − ${r})(x − ${s}), so the zeros are ${r} and ${s}.`));
    const base=20*a, pct=5*a, n=base*pct/100;
    math.push(q("Problem solving & data analysis",`A school library has ${base} science books. If ${pct}% are about astronomy, how many astronomy books does it have?`,String(n),[String(base-n),String(n+5),String(n*2)],`Multiply the total by the decimal percentage: ${base} × ${pct}/100 = ${n}.`));
    math.push(q("Geometry & trigonometry",`A right triangle has legs of lengths ${3*a} and ${4*a}. What is the hypotenuse?`,String(5*a),[String(7*a),String(a),String(25*a)],`Using the Pythagorean theorem, √(${3*a}² + ${4*a}²) = ${5*a}.`));
    const v=3*a;
    math.push(q("Problem solving & data analysis",`The mean of four numbers is ${v}. Three of them are ${v-2}, ${v}, and ${v+4}. What is the fourth?`,String(v-2),[String(v+2),String(v+4),String(v)],`The sum is ${4*v}; subtract the three known values to obtain ${v-2}.`));
  }
  const reading=[
    q("Information & ideas","A researcher found that seedlings grown under blue light developed longer roots than seedlings under red light. All other recorded conditions were identical. Which conclusion is best supported?","Light color may affect root length under the tested conditions.",["Blue light is best for all plant growth.","Red light prevents roots from developing.","The seedlings had identical root lengths."],"The experiment supports a limited association under its specific conditions, not a broad claim about all plants."),
    q("Craft & structure","The following sentence describes a city park: 'At midday the paths were crowded, but by dusk they had become tranquil.' As used here, tranquil most nearly means:","peaceful",["bright","narrow","unfamiliar"],"The contrast with crowded conditions indicates a quiet, peaceful setting."),
    q("Expression of ideas","The team expected the new insulation to reduce heat loss. _____, measurements showed that the building lost heat just as quickly. Which transition fits?","However",["Therefore","Furthermore","Similarly"],"The second sentence contradicts the team's expectation."),
    q("Standard English conventions","Which choice completes the sentence? 'Each of the three instruments _____ a separate calibration.'","requires",["require","requiring","have required"],"The singular subject 'each' takes the singular verb 'requires'."),
    q("Standard English conventions","Which sentence uses punctuation correctly?","The sample cooled overnight; the researchers measured it at dawn.",["The sample cooled overnight, the researchers measured it at dawn.","The sample cooled overnight the researchers measured it at dawn.","The sample cooled overnight; and at dawn."],"A semicolon correctly joins two independent clauses."),
    q("Information & ideas","A museum recorded 1,200 visits in March and 1,500 in April after introducing free weekend tours. What can reasonably be concluded?","Visits increased by 300 from March to April.",["The tours caused all 300 additional visits.","All April visitors took a tour.","Visits increased by 50 percent."],"The counts establish an increase of 300; they do not by themselves establish causation."),
    q("Craft & structure","The engineer described the initial design as provisional because several parts were still being tested. Provisional most nearly means:","temporary",["permanent","expensive","decorative"],"The design is not yet final because testing is ongoing."),
    q("Expression of ideas","Notes: A city added 18 km of bike paths in 2022. It added another 12 km in 2023. A student wants to emphasize the combined addition. Which sentence achieves this?","The city added 30 km of bike paths across the two years.",["The city has bike paths.","In 2022 the city added 18 km.","In 2023 the city added 12 km."],"The combined distance is 18 + 12 = 30 km."),
    q("Standard English conventions","Choose the correct completion: 'Neither the map nor the written directions _____ the trail closure.'","mention",["mentions","mentioning","has mentioned"],"With neither/nor, the verb agrees with the nearer subject, plural 'directions'."),
    q("Information & ideas","A historian compared letters written by two travelers. One describes the market as lively and welcoming; the other describes it as crowded and confusing. What difference does the comparison illustrate?","The travelers interpreted a similar setting differently.",["The travelers visited different planets.","Both travelers disliked the market.","The market was certainly empty."],"The accounts provide contrasting perspectives on a similar environment."),
    q("Craft & structure","A writer first explains how coral reefs support marine life, then describes threats to reefs and finally discusses restoration projects. What is the main structure?","Importance, challenges, and responses",["A chronological biography","A list of unrelated definitions","An argument against restoration"],"The text progresses from importance to threats to ways of addressing them."),
    q("Expression of ideas","Which transition completes the sentence? 'The cave remains cool throughout the year. _____, its temperature varies little between summer and winter.'","In fact",["Nevertheless","Instead","Conversely"],"The second statement reinforces the first with a related detail.")
  ];
  const science=[
    q("Disease Detectives","A cohort contains 40 exposed people, of whom 12 become ill, and 60 unexposed people, of whom 6 become ill. What is the relative risk?","3",["2","0.3","6"],"RR = (12/40)/(6/60) = 0.30/0.10 = 3."),
    q("Disease Detectives","Which study design starts by enrolling people with and without a disease and comparing their prior exposures?","Case-control study",["Prospective cohort study","Randomized controlled trial","Ecological study"],"A case-control study begins with disease status and assesses past exposures."),
    q("Disease Detectives","In a population of 500 people, 25 newly develop a disease during a period. Assuming all were initially at risk, what is the incidence proportion?","5%",["0.5%","20%","25%"],"Incidence proportion = new cases / initially at-risk population = 25/500 = 5%."),
    q("Disease Detectives","Which action is an example of primary prevention?","Vaccination before exposure",["Screening for early disease","Rehabilitation after illness","Treatment of diagnosed disease"],"Primary prevention aims to prevent disease before it occurs."),
    q("Disease Detectives","A test correctly detects 90 of 100 people who have a condition. What is its sensitivity?","90%",["10%","100%","Insufficient data"],"Sensitivity = true positives / all people with the condition = 90/100."),
    q("Disease Detectives","If a disease has R₀ = 4 in a simple homogeneous model with perfect immunity, what is the theoretical herd immunity threshold?","75%",["25%","50%","100%"],"The idealized threshold is 1 − 1/R₀ = 1 − 1/4 = 75%."),
    q("Chemistry","Which describes an isotope of carbon-12?","A carbon atom with eight neutrons",["An atom with seven protons","A carbon atom with six neutrons and six protons","An atom with eight protons"],"Carbon has six protons; carbon with eight neutrons is carbon-14."),
    q("Chemistry","How many moles are in 36.0 g of water, using a molar mass of 18.0 g/mol?","2.00 mol",["0.500 mol","18.0 mol","648 mol"],"Amount = mass / molar mass = 36.0/18.0 = 2.00 mol."),
    q("Chemistry","For 2H₂ + O₂ → 2H₂O, how many moles of water form from 4 moles of H₂ when oxygen is in excess?","4 mol",["2 mol","8 mol","1 mol"],"The balanced coefficients give a 1:1 ratio of hydrogen to water."),
    q("Chemistry","What happens to the pressure of an ideal gas if its volume halves at constant temperature and amount?","It doubles.",["It halves.","It stays unchanged.","It becomes zero."],"Boyle’s law gives P₁V₁ = P₂V₂."),
    q("Chemistry","Which bond type involves sharing electron pairs?","Covalent",["Ionic","Metallic lattice only","Hydrogen bond"],"Covalent bonds form when atoms share electron pairs."),
    q("Chemistry","At 25 °C, a solution has pH 3. Its hydrogen ion concentration is approximately:","0.001 mol/L",["3 mol/L","0.003 mol/L","1000 mol/L"],"pH = −log₁₀[H⁺], so [H⁺] = 10⁻³ mol/L."),
    q("Astronomy & solar system","Why do we see phases of the Moon?","We see different fractions of its sunlit hemisphere.",["Earth’s shadow covers the Moon every week.","The Moon produces different amounts of light.","The Sun changes its size."],"Half of the Moon is illuminated; its orbit changes the portion visible from Earth."),
    q("Astronomy & solar system","A planet orbits farther from its star than another planet orbiting the same star. For approximately circular orbits, which is generally true?","Its orbital period is longer.",["Its orbital period is shorter.","Its period is identical.","Its period is unrelated to distance."],"Kepler's third law relates orbital period to orbital size."),
    q("Astronomy & solar system","Which evidence is especially useful for identifying elements in a star’s atmosphere?","Spectral absorption lines",["Its apparent angular diameter alone","The number of nearby planets","Its distance alone"],"Elements absorb and emit light at characteristic wavelengths."),
    q("Astronomy & solar system","Which objects are primarily responsible for Earth’s ocean tides?","The Moon and Sun",["Mars and Jupiter","Earth’s magnetic field","The asteroid belt"],"Differential gravitational forces from the Moon and Sun drive ocean tides."),
    q("Astronomy & solar system","Why are impact craters generally preserved longer on the Moon than Earth?","The Moon has little atmospheric weathering or surface recycling.",["The Moon is made entirely of ice.","Earth receives no impacts.","The Moon has a denser atmosphere."],"Earth's erosion and active geology erase many old craters."),
    q("Genetics & protein biology","In a cross between two heterozygotes Aa × Aa, what fraction of offspring are expected to have genotype aa?","1/4",["1/2","3/4","1"],"Each parent passes a with probability 1/2; multiply independent probabilities."),
    q("Genetics & protein biology","Which cellular process makes RNA from a DNA template?","Transcription",["Translation","Replication","Osmosis"],"Transcription synthesizes RNA complementary to a DNA template."),
    q("Genetics & protein biology","The primary structure of a protein is its:","Amino acid sequence",["Overall three-dimensional shape","Association of multiple subunits","Arrangement of DNA bases"],"Primary structure is the ordered sequence of amino acids."),
    q("Genetics & protein biology","Why can high temperatures reduce the activity of many enzymes?","They can disrupt the enzyme's three-dimensional structure.",["They always remove every peptide bond.","They increase the enzyme's genetic code.","They turn all enzymes into carbohydrates."],"Denaturation can alter the active site's shape and reduce catalytic activity."),
    q("Genetics & protein biology","What does a ribosome do during translation?","Assembles a polypeptide using mRNA information",["Copies DNA into DNA","Breaks all proteins into amino acids","Synthesizes lipids from starch"],"Ribosomes read mRNA codons and join amino acids."),
    q("Ecology","In a simple food chain, which organisms convert solar energy into chemical energy?","Primary producers",["Primary consumers","Secondary consumers","Decomposers only"],"Photosynthetic producers use light to build organic molecules."),
    q("Ecology","If a population approaches the carrying capacity of its environment, its growth rate typically:","Decreases",["Increases indefinitely","Doubles every generation","Becomes independent of available resources"],"Resource limitation causes growth to slow near carrying capacity."),
    q("Ecology","Which describes mutualism?","Both interacting species benefit.",["One benefits and one is harmed.","One benefits and the other is unaffected.","Both are necessarily harmed."],"Mutualism is an interaction with benefits for both partners."),
    q("Ecology","Why does available energy generally decrease between trophic levels?","Organisms use energy for metabolism, and much is dissipated as heat.",["Energy is destroyed by producers.","Consumers convert all food into biomass.","Sunlight decreases with every organism."],"Only a portion of assimilated energy becomes biomass available to the next level."),
    q("Earth science","Which rock forms when magma slowly cools beneath the surface?","Intrusive igneous rock",["Extrusive igneous rock","Clastic sedimentary rock","Fossiliferous limestone"],"Slow underground cooling creates intrusive igneous rock."),
    q("Earth science","A reverse fault most commonly results from which stress?","Compression",["Tension","No stress","Surface evaporation"],"Compression shortens the crust and can move the hanging wall upward."),
    q("Earth science","Which process changes water vapor directly into liquid droplets?","Condensation",["Evaporation","Sublimation","Melting"],"Condensation is the transition from vapor to liquid."),
    q("Earth science","What usually happens to the density of ocean water when salinity increases at constant temperature?","It increases.",["It decreases.","It remains exactly the same.","It becomes zero."],"Dissolved salts increase seawater density at a given temperature."),
    q("Physics & circuits","A 6 V potential difference is applied across a 3 Ω resistor. What is the current?","2 A",["18 A","0.5 A","3 A"],"Ohm’s law: I = V/R = 6/3 = 2 A."),
    q("Physics & circuits","Two resistors of 4 Ω and 6 Ω are connected in series. What is the equivalent resistance?","10 Ω",["2 Ω","2.4 Ω","24 Ω"],"Series resistances add directly."),
    q("Physics & circuits","A 2 kg object accelerates at 3 m/s². What is the net force?","6 N",["1.5 N","5 N","9 N"],"Newton’s second law: F = ma = 2 × 3 = 6 N.")
  ];
  const banks={"SAT/PSAT Math":math,"SAT/PSAT Reading & Writing":reading,"Science Olympiad foundations":science};
  const $=id=>document.getElementById(id);
  const shuffle=arr=>{const x=[...arr];for(let i=x.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[x[i],x[j]]=[x[j],x[i]];}return x;};
  let questions=[],index=0,score=0,answered=false,missed=[],sessionOwner=null;
  function owner(){try{return window.estudiosoAccount()||null;}catch{return null;}}
  const bank=$("bank-kind"),topic=$("bank-topic");
  function populate(){topic.replaceChildren(new Option("All topics",""));[...new Set(banks[bank.value].map(x=>x.topic))].forEach(t=>topic.add(new Option(t,t)));updateCount();}
  function updateCount(){const n=banks[bank.value].filter(x=>!topic.value||x.topic===topic.value).length;$("bank-count-info").textContent=n+" questions available in this selection.";}
  function show(){
    const root=$("bank-question");root.replaceChildren();$("bank-feedback").textContent="";$("bank-next").hidden=true;
    if(index>=questions.length){
      $("bank-progress").textContent="Practice complete";const h=document.createElement("h3");h.textContent=score+" / "+questions.length+" correct";root.append(h);
      const p=document.createElement("p");p.textContent=missed.length?"Missed topics: "+[...new Set(missed.map(x=>x.topic))].join(", "):"Every answer was correct.";root.append(p);$("bank-review").hidden=!missed.length;return;
    }
    answered=false;const item=questions[index];$("bank-progress").textContent=(index+1)+" / "+questions.length+" · "+item.topic;
    const h=document.createElement("h3");h.textContent=item.prompt;root.append(h);
    const options=document.createElement("div");options.style.cssText="display:grid;gap:9px;margin-top:18px";
    shuffle(item.options).forEach(value=>{
      const b=document.createElement("button");b.type="button";b.className="secondary-btn";b.style.cssText="text-align:left;white-space:normal;padding:12px";b.textContent=value;
      b.onclick=()=>{if(answered||owner()!==sessionOwner)return;answered=true;const correct=value===item.answer;if(correct)score++;else missed.push(item);for(const button of options.children)button.disabled=true;$("bank-feedback").textContent=(correct?"Correct. ":"Incorrect. Correct answer: "+item.answer+". ")+item.why;$("bank-next").hidden=false;$("bank-next").focus();};options.append(b);
    });root.append(options);
  }
  function start(items){sessionOwner=owner();questions=shuffle(items);index=0;score=0;missed=[];$("bank-review").hidden=true;show();}
  if(bank){
    Object.keys(banks).forEach(x=>bank.add(new Option(x,x)));bank.onchange=populate;topic.onchange=updateCount;populate();
    $("bank-start").onclick=()=>start(shuffle(banks[bank.value].filter(x=>!topic.value||x.topic===topic.value)).slice(0,Number($("bank-size").value)));
    $("bank-next").onclick=()=>{if(answered&&owner()===sessionOwner){index++;show();}};
    $("bank-review").onclick=()=>{if(owner()===sessionOwner)start(missed);};
    document.addEventListener("estudioso:account",()=>{questions=[];missed=[];$("bank-question").replaceChildren();$("bank-progress").textContent="Choose a practice bank to start.";$("bank-feedback").textContent="";$("bank-next").hidden=true;$("bank-review").hidden=true;});
  }
})();
