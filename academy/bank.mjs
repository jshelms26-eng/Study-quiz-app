// Original independent practice items, not College Board questions.
const rows={
'AP Biology':[
['Cell biology','Which change increases membrane fluidity at low temperatures?','More unsaturated fatty acids','More saturated fatty acids','More covalent crosslinks','More cellulose','Double bonds kink tails, reducing tight packing.'],
['Cell biology','A cell in a hypertonic solution loses volume because…','Water moves out by osmosis','Solute always moves out','ATP pumps water out','Water moves in','Water moves toward the side with higher effective solute concentration.'],
['Energetics','Why does a competitive inhibitor raise apparent Km?','More substrate is needed to reach half-maximal velocity','It permanently destroys enzymes','It lowers substrate concentration only','It raises Vmax','Substrate competes for active sites; enough substrate can overcome inhibition.'],
['Energetics','Where is oxygen consumed in aerobic respiration?','Electron transport chain','Glycolysis','Citric acid cycle directly','ATP synthase','Oxygen accepts electrons at the end of the chain, forming water.'],
['Genetics','An Aa × Aa cross gives what probability of aa?','1/4','1/2','3/4','1','Each parent contributes a with probability 1/2.'],
['Evolution','Genetic drift has its largest effect in which population?','Small isolated population','Very large randomly mating population','Population with no reproduction','All populations equally','Random sampling fluctuations are proportionally larger in small populations.'],
['Ecology','What is likely when a predator population falls suddenly?','Its prey population may initially rise','All producers vanish instantly','Energy transfer becomes 100%','Prey necessarily decreases','Reduced predation can increase prey survival, other factors held constant.'],
['Gene expression','What does an enhancer typically influence?','Transcription rate','DNA base pairing rules','Ribosome structure directly','Chromosome number','Regulatory proteins bind enhancers to influence transcription.']],
'AP Chemistry':[
['Atomic structure','Which has the largest first ionization energy: Li, Na, K or Rb?','Li','Na','K','Rb','The valence electron is closest to the nucleus and experiences less shielding in Li.'],
['Bonding','What is the shape of NH3?','Trigonal pyramidal','Trigonal planar','Linear','Tetrahedral molecular shape','Three bonds and one lone pair give trigonal pyramidal molecular geometry.'],
['Stoichiometry','How many moles of CO2 form from complete combustion of 3 mol CH4?','3','6','1','12','CH4 + 2 O2 → CO2 + 2 H2O, a 1:1 ratio.'],
['Kinetics','Doubling [A] quadruples the reaction rate. Order in A?','2','1','0','4','rate ∝ [A]², so 2² = 4.'],
['Equilibrium','For N2 + 3 H2 ⇌ 2 NH3, increasing pressure favors…','NH3','N2 and H2','Neither side','The catalyst','The product side has fewer gas molecules.'],
['Acids and bases','What is pH of 0.001 M HCl at 25°C?','3','1','11','7','Strong acid dissociates fully: −log(0.001)=3.'],
['Thermodynamics','At constant T and P, which indicates spontaneity?','ΔG < 0','ΔH > 0 always','ΔS < 0 always','ΔG > 0','Negative Gibbs energy indicates a spontaneous direction.'],
['Electrochemistry','Where does oxidation occur in an electrochemical cell?','Anode','Cathode','Salt bridge','Both electrodes always','Oxidation is loss of electrons at the anode.']],
'AP Physics 1':[
['Kinematics','A car goes from rest to 12 m/s in 4 s with constant acceleration. Acceleration?','3 m/s²','48 m/s²','8 m/s²','0.33 m/s²','Change in velocity divided by time is 12/4.'],
['Forces','A 4 kg object has a net 12 N force. Acceleration?','3 m/s²','48 m/s²','8 m/s²','0.33 m/s²','Newton’s second law: a=F/m.'],
['Energy','A 2 kg object travels at 5 m/s. Kinetic energy?','25 J','10 J','50 J','5 J','K=mv²/2.'],
['Momentum','Two objects collide in an isolated system. Which quantity must be conserved?','Total momentum','Kinetic energy always','Each velocity','Each momentum','Internal forces cancel; total momentum remains constant.'],
['Rotation','A perpendicular 10 N force acts 0.3 m from an axle. Torque?','3 N·m','30 N·m','0.03 N·m','33 N·m','τ=rF sin θ, with θ=90°.'],
['Oscillations','Doubling the mass of an ideal spring oscillator multiplies its period by…','√2','2','1/2','4','T=2π√(m/k).'],
['Fluids','An object floats at rest. Its buoyant force equals…','Its weight','Its mass','The entire fluid weight','Zero','Vertical forces balance at equilibrium.'],
['Gravitation','Doubling separation of two point masses changes gravitational force by what factor?','1/4','1/2','2','4','Gravitational force is proportional to 1/r².']],
'AP Calculus AB':[
['Limits','lim x→2 (x²−4)/(x−2) = ?','4','0','2','Undefined','Factor the numerator to cancel x−2 for x≠2.'],
['Differentiation','Derivative of x³−4x?','3x²−4','x²−4','3x²','3x−4','Use the power rule on each term.'],
['Chain rule','Derivative of sin(3x)?','3cos(3x)','cos(3x)','−3cos(3x)','3sin(3x)','Differentiate sine, multiply by inner derivative 3.'],
['Applications','At a differentiable interior local maximum, f′ must equal…','0','1','−1','f(x)','Fermat’s theorem: the tangent is horizontal.'],
['Integration','∫ from 0 to 2 of 3x² dx = ?','8','12','4','6','Antiderivative x³ gives 8−0.'],
['Differential equations','If dy/dx=2y and y(0)=3, y=?','3e^(2x)','2e^(3x)','3+2x','3e^x','Exponential growth rate is 2; initial value is 3.'],
['Applications','Velocity v(t)=2t−4. When does direction reverse?','t=2','t=4','t=0','Never','v crosses zero from negative to positive at t=2.'],
['Integration','Average value of f(x)=x on [0,6]?','3','6','18','1','Integral 18 divided by interval length 6.']],
'AP Statistics':[
['Data','Which measure is most resistant to a large outlier?','Median','Mean','Range','Standard deviation','The median depends on order rather than magnitude.'],
['Sampling','Random assignment in an experiment primarily supports…','Causal inference','Generalization to every population','Eliminating all measurement error','Increasing the sample mean','Random assignment tends to balance confounders across treatment groups.'],
['Probability','For independent events with P(A)=.4 and P(B)=.5, P(A∩B)=?','0.20','0.90','0.10','0.45','Multiply independent probabilities.'],
['Distributions','For a binomial distribution with n=25, p=.2, mean=?','5','20','0.2','25','Expected value np.'],
['Inference','A 95% confidence procedure means that in repeated sampling…','About 95% of intervals capture the fixed parameter','The parameter changes between samples','95% of observations lie in each interval','All intervals contain the sample mean and parameter','Coverage refers to the long-run procedure.'],
['Inference','A p-value of .03 at α=.05 leads to…','Rejecting the null hypothesis','Proving the alternative true','Accepting the null as true','Changing α to .03','The p-value is below the prespecified significance level.'],
['Regression','A residual equals…','Observed minus predicted','Predicted minus mean','Correlation squared','Slope times x','Residual is the vertical error y−ŷ.'],
['Distributions','Increasing sample size reduces the standard error of a mean by what relationship?','1/√n','1/n²','n','√n','The standard error is σ/√n for independent observations.']],
'AP U.S. History':[
['Colonial era','Which principle motivated colonial opposition to many British taxes?','No taxation without representation','Universal royal authority','Abolition of all trade','Support for mercantilist monopolies','Colonists objected to parliamentary taxation without elected representation there.'],
['Founding','Which design checks power between branches?','Separation of powers','Hereditary succession','Unitary monarchy','Direct rule by courts','Separate institutions have powers that constrain one another.'],
['Expansion','The Louisiana Purchase primarily increased…','Territory under U.S. control','European control of Atlantic ports','Federal tariffs','Number of states immediately to 50','The purchase greatly expanded the country’s land area.'],
['Civil War era','The Fourteenth Amendment established…','Birthright citizenship and equal protection','Direct election of senators','Prohibition','Women’s suffrage','It defines citizenship and restricts states from denying equal protection.'],
['Industrialization','Progressive reformers often sought…','Regulation of concentrated corporate power','A return to hereditary monarchy','End of public education','Removal of all labor laws','Many reformers sought oversight and responses to industrial social problems.'],
['Depression','The New Deal expanded which role?','Federal economic relief and regulation','Isolation from the domestic economy','Elimination of federal agencies','State sovereignty over currency','Relief, recovery and reform programs broadened federal activity.'],
['Cold War','Containment aimed primarily to…','Limit the spread of Soviet influence','End all trade globally','Restore colonial empires','Abolish NATO','The strategy sought to limit communist geopolitical expansion.'],
['Civil rights','The Civil Rights Act of 1964 addressed…','Discrimination in public accommodations and employment','Direct election of president','Income tax abolition','Statehood for territories','The law prohibited discrimination in key areas.']],
'AP Psychology':[
['Research','A variable experimentally manipulated is the…','Independent variable','Dependent variable','Random error','Population parameter','Researchers deliberately vary the independent variable.'],
['Biological bases','In neurons, myelin primarily…','Speeds signal conduction','Produces genetic code','Stores all memories','Prevents action potentials','Insulation enables saltatory conduction.'],
['Cognition','Which strategy most directly practices retrieval?','Answering questions without looking at notes','Rereading a chapter repeatedly','Highlighting every sentence','Copying a passage verbatim','Active recall strengthens access to information.'],
['Learning','An unpleasant buzzer stops when a button is pressed, increasing pressing. This is…','Negative reinforcement','Positive punishment','Extinction','Classical conditioning only','Removing an aversive stimulus increases behavior.'],
['Development','Object permanence refers to understanding that…','Objects exist even when unseen','Objects never move','All memories are permanent','All objects are alive','Children develop an understanding of continued existence outside perception.'],
['Social psychology','Conformity is most directly…','Changing behavior to match a group','Ignoring all social cues','An involuntary reflex','A memory error only','Group norms can influence individual responses.'],
['Sensation','Sensory adaptation explains why…','A constant smell becomes less noticeable','Every stimulus intensifies indefinitely','Vision always worsens with light','Memory is entirely visual','Sensitivity decreases under sustained stimulation.'],
['Memory','The limited capacity system used to manipulate information is…','Working memory','Procedural memory','Sensory threshold','Long-term semantic memory','Working memory temporarily holds and processes information.']]
};
export const QUESTIONS=Object.entries(rows).flatMap(([course,qs],ci)=>qs.map(([topic,prompt,answer,...rest],i)=>({id:'ap-'+ci+'-'+i,course,topic,prompt,answer,choices:[answer,...rest.slice(0,3)],explain:rest[3]})));
export const COURSES=Object.keys(rows);
export const WRITING={
'AP Biology':['Design an experiment testing temperature effects on enzyme activity.','Identify independent and dependent variables; use controls and replicates; predict a non-linear relationship and explain denaturation.'],
'AP Chemistry':['Explain how increasing temperature changes an endothermic equilibrium.','Treat heat as a reactant; equilibrium shifts toward products; distinguish equilibrium from reaction rate.'],
'AP Physics 1':['Explain a collision using momentum and energy conservation.','Define system; explain negligible external impulse; distinguish elastic and inelastic collisions.'],
'AP Calculus AB':['Explain how the sign of f′ and f″ describes the graph of f.','Positive/negative first derivative gives increase/decrease; positive/negative second derivative gives concavity; justify extrema using sign changes.'],
'AP Statistics':['Design a randomized experiment comparing two study methods.','Describe assignment, outcome, controls, replication and limits of generalization.'],
'AP U.S. History':['Explain one cause and one consequence of industrialization in the late 1800s.','Provide a defensible claim, specific evidence, and a clear causal link.'],
'AP Psychology':['Describe an experiment testing retrieval practice on later recall.','State hypothesis, random assignment, operationalized recall measure, and ethical consent.']
};
