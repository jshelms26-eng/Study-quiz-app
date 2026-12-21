// Season scope derived from official 2027 event slate; independently authored practice.
export const SEASON=2027;
export const SOURCES={
 B:'https://www.soinc.org/events/2027-division-b-events',
 C:'https://www.soinc.org/events/2027-division-c-events',
 slate:'https://www.soinc.org/sites/default/files/uploaded_files/Div_B_C_27_Slate.pdf'
};
const e=(id,title,divisions,category,scope,topics,kind='study')=>({id,title,divisions:divisions.split(''),category,scope,topics:topics.split('|'),kind});
export const EVENTS=[
e('anatomy','Anatomy and Physiology','BC','Life science','2027 focus: digestive, immune and respiratory systems.',['Digestion','Immunity','Respiration'].join('|')),
e('botany','Botany','BC','Life science','Plant structure, function, reproduction and ecology.','Structure|Transport|Reproduction|Physiology'),
e('disease','Disease Detectives','BC','Life science','Epidemiology, outbreak investigation, study design and data analysis.','Study design|Risk measures|Outbreaks|Surveillance|Prevention|Bias and causality'),
e('heredity','Heredity','B','Life science','Inheritance, molecular genetics and chromosome behavior.','Inheritance|Cell division|Molecular genetics'),
e('designer','Designer Genes','C','Life science','Genetics, molecular biology, biotechnology and population genetics.','Inheritance|Molecular genetics|Biotechnology|Population genetics'),
e('water','Water Quality','BC','Life science','2027 focus: marine environments and estuaries.','Water chemistry|Ecology|Indicators|Estuaries'),
e('dynamic','Dynamic Planet','BC','Earth and space','2027 focus: freshwater processes and systems.','Watersheds|Groundwater|Lakes|Streams'),
e('meteorology','Meteorology','B','Earth and space','2027 focus: severe storms.','Atmospheric processes|Storms|Weather maps'),
e('remote','Remote Sensing','BC','Earth and space','Interpreting observations of Earth using satellite and airborne sensors.','Spectra|Sensors|Image interpretation|Resolution'),
e('rocks','Rocks and Minerals','BC','Earth and space','Mineral properties, rock identification and geologic processes.','Mineral properties|Igneous|Sedimentary|Metamorphic'),
e('solar','Solar System','B','Earth and space','Solar-system science and comparative planetary processes.','Orbits|Planetary geology|Atmospheres|Small bodies'),
e('astronomy','Astronomy','C','Earth and space','Stellar and observational astronomy; consult current object list.','Stellar evolution|Observations|Distances|Spectra'),
e('circuit','Circuit Lab','BC','Physical science','Electric circuits and quantitative electrical reasoning.','DC circuits|Power|Measurement'),
e('crime','Crime Busters','B','Physical science','Evidence interpretation and scientific identification concepts.','Evidence|Observations|Chromatography'),
e('forensics','Forensics','C','Physical science','Scientific evidence interpretation and analytical reasoning.','Evidence|Chromatography|Microscopy|Data interpretation'),
e('food','Food Science','B','Physical science','Food chemistry and scientific analysis.','Food chemistry|Emulsions|Enzymes'),
e('hovercraft','Hovercraft','BC','Physical science','Conceptual mechanics and experimental analysis; physical event not simulated.','Forces|Pressure|Motion','concept'),
e('thermo','Thermodynamics','BC','Physical science','Heat transfer, energy and thermal behavior.','Heat transfer|Energy|Temperature'),
e('chem','Chemistry Lab','C','Physical science','2027 focus: kinetics and gases. Practice calculations and experimental interpretation.','Kinetics|Gas laws|Rate laws|Experimental analysis'),
e('protein','Protein Modeling','C','Physical science','Amino acids, protein structure, folding and interpretation of molecular information.','Amino acids|Structure|Interactions|Function|Experimental methods'),
e('boom','Boomilever','BC','Engineering','Structural mechanics and interpreting test data; no physical build simulation.','Forces|Structures|Data analysis','concept'),
e('glider','Elastic Launched Glider','B','Engineering','Conceptual flight mechanics and measurement.','Flight|Forces|Data analysis','concept'),
e('roller','Roller Coaster','B','Engineering','Mechanics, energy and motion concepts.','Energy|Motion|Data analysis','concept'),
e('scrambler','Scrambler','B','Engineering','Mechanics and experimental measurement concepts.','Motion|Forces|Data analysis','concept'),
e('vehicle','Electric Vehicle','C','Engineering','Motion, electrical energy and measurement concepts.','Motion|Energy|Data analysis','concept'),
e('mission','Mission Possible','C','Engineering','Energy transfer, simple mechanisms and systems thinking.','Energy|Systems|Data analysis','concept'),
e('wright','Wright Stuff','C','Engineering','Flight principles and experiment interpretation.','Flight|Forces|Data analysis','concept'),
e('code','Codebusters','BC','Scientific inquiry','Original classical-cipher reasoning, not official tournament problems.','Substitution|Transposition|Patterns|Decoding'),
e('experimental','Experimental Design','BC','Scientific inquiry','Designing controlled experiments, evaluating data and communicating conclusions.','Variables|Method|Data analysis|Validity'),
e('parachute','Ping-Pong Parachute','BC','Scientific inquiry','Conceptual motion, drag and experimental analysis.','Forces|Motion|Data analysis','concept'),
e('write','Write It Do It','B','Scientific inquiry','Precision and clarity in written instructions; physical communication task not simulated.','Communication|Spatial descriptions|Evaluation','concept'),
e('cad','Engineering CAD','C','Scientific inquiry','Engineering drawing, dimensions and spatial reasoning; no CAD application simulation.','Views|Dimensions|Geometry','concept')
];
export const BY_EVENT=Object.fromEntries(EVENTS.map(x=>[x.id,x]));
export const CATEGORIES=[...new Set(EVENTS.map(e=>e.category))];
