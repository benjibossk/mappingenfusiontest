#ifdef WORKBENCH
//! mapgen.json, written by the reforger-mapper web tool (docs/ARCHITECTURE.md).
//! JSON keys are the member names below.
class MG_ProjectShape : JsonApiStruct
{
	string id;
	string kind;			//!< "polyline" or "spline" (roads)
	bool closed;
	ref array<float> points = {};	//!< world X/Z pairs
	string generator;		//!< "{GUID}path.et"
	ref array<string> paramKeys = {};	//!< generator properties (RoadWidth, AdjustHeightMap...)
	ref array<string> paramValues = {};
	ref array<float> lift = {};	//!< optional metres above the terrain per point (water level); empty = on the terrain
	ref array<int> junctions = {};	//!< power line: point indices where a branch leaves (default m_JunctionData)
	string layer;		//!< optional layer MG_<layer> (Atelier zones: Zone_<name>_*); empty = by generator family
	bool powerSource;		//!< power line: point 0 is a power source (SCR_PowerlineGeneratorJunctionData.m_bPowerSource)
	bool perPoint;		//!< power line: one pole per point (SCR_PowerlineGeneratorPointData.m_bGeneratePerPoint)

	void MG_ProjectShape()
	{
		RegV("id");
		RegV("kind");
		RegV("closed");
		RegV("points");
		RegV("generator");
		RegV("paramKeys");
		RegV("paramValues");
		RegV("lift");
		RegV("powerSource");
		RegV("junctions");
		RegV("perPoint");
		RegV("layer");
	}
}

//! single prefab placed on the terrain (road signs...)
class MG_ProjectEntity : JsonApiStruct
{
	string id;
	string prefab;		//!< "{GUID}path.et" or bare path (resolved)
	float x;
	float z;
	int yaw;			//!< degrees (int: JsonApiStruct leaves a float field at 0 when the JSON value is an integer)
	int ycm;			//!< absolute height in cm (bridges); 0 = on the terrain
	string layer;		//!< "<type>_<ix>_<iz>" (web tool, 2 km squares) -> layer MG_<layer>; empty = MG_RoadSigns
	int pitch;			//!< degrees, tilt on the slope (small props / fences); 0 = upright
	int roll;
	int pitchcd;		//!< centi-degrees, exact tilt of pitched bridge decks (wins over pitch / roll)
	int rollcd;
	int yawcd;			//!< centi-degrees, exact yaw when it has decimals (web bridge); wins over yaw
	int scalepm;		//!< uniform scale in per mille (vanilla tree / bush size variation); 0 = 1

	void MG_ProjectEntity()
	{
		RegV("id");
		RegV("prefab");
		RegV("x");
		RegV("z");
		RegV("yaw");
		RegV("ycm");
		RegV("layer");
		RegV("pitch");
		RegV("roll");
		RegV("pitchcd");
		RegV("rollcd");
		RegV("scalepm");
		RegV("yawcd");
	}
}

class MG_Project : JsonApiStruct
{
	int version;
	ref array<ref MG_ProjectShape> shapes = {};
	ref array<ref MG_ProjectEntity> entities = {};
	ref array<float> remove = {};	//!< X/Z pairs: origins of objects already in the world to delete (taken over or removed in the web map)
	ref array<string> clear = {};	//!< extra name families to delete before building (Atelier zone delete / regenerate: "MGZ<name>_")
	ref array<string> locked = {};	//!< names never removed; an entry ending with * is a name prefix (bridge: profile/MapGen/locked.json)
	ref array<string> clearFamilies = {};	//!< more families to replace although nothing of them is sent (what a previous send made: bridge families.json)
	int ffBiome;	//!< Freedom Fighters JWK_EWorldBiome flag (1 woodland, 2 winter, 4 desert, 8 jungle), 0 = leave as is

	void MG_Project()
	{
		RegV("version");
		RegV("shapes");
		RegV("entities");
		RegV("remove");
		RegV("locked");
		RegV("clearFamilies");
		RegV("clear");
		RegV("ffBiome");
	}
}

//! Shared by the plugin (menu) and the MG_ApplyProject NET API handler (web bridge).
class MG_ProjectApplier
{
	//! Layer id by name in the current sub-scene, created on first use (keeps "default" for hand-placed things)
	static int Layer(WorldEditorAPI api, string name)
	{
		int sub = api.GetCurrentSubScene();
		int id = api.GetSubsceneLayerId(sub, name);
		if (id > 0 && api.GetSubsceneLayerPath(sub, id) == name)
			return id;
		string path = api.CreateSubsceneLayer(sub, name);
		id = api.GetSubsceneLayerId(sub, path);
		if (id <= 0)
		{
			Print("[MapGen] cannot create layer " + name + ", using the current one", LogLevel.WARNING);
			return api.GetCurrentEntityLayerId();
		}
		return id;
	}

	//! ROAD_x spline -> MG_Roads, its barriers/posts -> MG_RoadFurniture, any other shape -> one layer
	//! per generator family, from the folder after WEGenerators/ (MG_Forest, MG_Hedges, MG_Water...)
	static string LayerFor(string id, string generator)
	{
		if (id.StartsWith("ROAD_"))
		{
			if (id.Contains("_BAR_") || id.Contains("_POST_"))
				return "MG_RoadFurniture";
			return "MG_Roads";
		}
		int at = generator.IndexOf("WEGenerators/");
		if (at < 0)
			return "MG_Shapes";
		string rest = generator.Substring(at + 13, generator.Length() - at - 13);
		int slash = rest.IndexOf("/");
		if (slash <= 0)
			return "MG_Shapes";
		return "MG_" + rest.Substring(0, slash);
	}

	//! shape layer: its own MG_<layer> when set (Atelier zones), else the generator family
	static int ShapeLayer(WorldEditorAPI api, MG_ProjectShape shape)
	{
		if (shape.layer != "")
			return Layer(api, "MG_" + shape.layer);
		return Layer(api, LayerFor(shape.id, shape.generator));
	}

	//! Returns a one-line report; it starts with "error:" on failure.
	//! debug labels (shape id floating over its middle), so screenshots tell which object is which
	static ref array<string> s_aLabels = {}; //!< "id x y z" for MG_LabelsPlugin

	static void Label(WorldEditorAPI api, MG_ProjectShape shape)
	{
		int n = shape.points.Count() / 2;
		if (n == 0)
			return;
		float x, z;
		if (shape.closed)
		{
			for (int i = 0; i < n; i++)
			{
				x += shape.points[i * 2] / n;
				z += shape.points[i * 2 + 1] / n;
			}
		}
		else
		{
			x = shape.points[(n / 2) * 2];
			z = shape.points[(n / 2) * 2 + 1];
		}
		float y = api.GetTerrainSurfaceY(x, z) + 6;
		s_aLabels.Insert(shape.id + " " + x.ToString() + " " + y.ToString() + " " + z.ToString());
	}

	//! writes the labels file and redraws the labels
	static void FlushLabels(WorldEditorAPI api)
	{
		FileHandle f = FileIO.OpenFile("$profile:MapGen/labels.txt", FileMode.WRITE);
		if (!f)
			return;
		foreach (string l : s_aLabels)
			f.WriteLine(l);
		f.Close();
		MG_LabelsPlugin.Refresh();
	}

	//! Freedom Fighters: sets m_iBiome on the JWK_WorldEntity of the world (if FF is in the world)
	static string SetFFBiome(WorldEditorAPI api, int value)
	{
		if (value <= 0)
			return "";
		for (int i = api.GetEditorEntityCount() - 1; i >= 0; i--)
		{
			IEntitySource src = api.GetEditorEntity(i);
			if (!src || !src.GetClassName().StartsWith("JWK_World"))
				continue;
			if (api.SetVariableValue(src, null, "m_iBiome", value.ToString()))
				return ", FF biome " + value.ToString();
			return ", FF biome not set";
		}
		return ", no JWK_WorldEntity (FF biome skipped)";
	}

	//! adds the family prefix of an id ("FIELD_4_Hedge_2" -> "FIELD_"); ids without "_" are ignored
	static void AddFamily(array<string> families, string id)
	{
		int u = id.IndexOf("_");
		if (u < 1)
			return;
		string fam = id.Substring(0, u + 1);
		if (!families.Contains(fam))
			families.Insert(fam);
	}

	//! true when the name is in the lock list (exact, or an entry "PREFIX*")
	static bool IsLocked(array<string> locked, string name)
	{
		if (!locked)
			return false;
		foreach (string l : locked)
		{
			if (l.EndsWith("*"))
			{
				if (name.StartsWith(l.Substring(0, l.Length() - 1)))
					return true;
			}
			else if (l == name)
				return true;
		}
		return false;
	}

	//! part: 0 = the whole project in one call; n >= 1 = only part n (1 = mapgen.json, which also clears the old
	//! families; n = mapgen.<n-1>.json, added on top) in its own edit action, so a 16 km build is sent part by part
	//! and can resume where it stopped. save: save the world after this call. hide: hide what is created in the
	//! editor viewport (fewer render buffers while building; Video out of memory at 550/4206 shapes on 16 km).
	static string Apply(string projectFile, int part = 0, bool save = false, bool hide = false)
	{
		WorldEditor worldEditor = Workbench.GetModule(WorldEditor);
		if (!worldEditor)
			return "error: WorldEditor module not loaded";

		WorldEditorAPI api = worldEditor.GetApi();
		if (!api)
			return "error: World Editor not in edit mode";

		if (!FileIO.FileExists(projectFile))
			return "error: project file not found: " + projectFile;

		MG_Project project = new MG_Project();
		string stem = projectFile.Substring(0, projectFile.Length() - 5);
		if (part > 1)
		{
			string partFile = stem + "." + (part - 1).ToString() + ".json";
			if (!FileIO.FileExists(partFile))
				return "error: part file not found: " + partFile;
			project.LoadFromFile(partFile);
		}
		else
			project.LoadFromFile(projectFile);
		// big projects come in parts (mapgen.1.json, mapgen.2.json...): the JSON reader fails on large files
		int nFiles = 1;
		while (part == 0 && FileIO.FileExists(stem + "." + nFiles.ToString() + ".json"))
		{
			MG_Project more = new MG_Project();
			more.LoadFromFile(stem + "." + nFiles.ToString() + ".json");
			foreach (MG_ProjectShape ms : more.shapes)
				project.shapes.Insert(ms);
			foreach (MG_ProjectEntity me : more.entities)
				project.entities.Insert(me);
			nFiles++;
		}
		Print(string.Format("[MapGen] read %1 file(s) (part %4): %2 shapes, %3 objects", nFiles, project.shapes.Count(), project.entities.Count(), part));

		api.ToggleGeneratorEvents(true);
		bool ownsAction = api.BeginEntityAction("MapGen apply project");

		// Replace the previous objects of each family sent (prefix up to the first "_": ROAD_, FIELD_, TREE_, TOWN_...)
		// at top level (children go with their parent). Only ROAD_/WATER_/SET_ were cleared before, so fields, trees,
		// hedges and towns piled up at each send (duplicate names, floating walls left at the old ground height).
		array<string> families = {};
		foreach (MG_ProjectShape fs : project.shapes)
			AddFamily(families, fs.id);
		foreach (MG_ProjectEntity fe : project.entities)
			AddFamily(families, fe.id);
		foreach (string cf : project.clearFamilies)
		{
			if (cf.Length() > 1 && cf.EndsWith("_") && !families.Contains(cf))
				families.Insert(cf);
		}
		foreach (string zc : project.clear)
		{
			if (zc.Length() > 2 && !families.Contains(zc))
				families.Insert(zc);
		}
		array<IEntitySource> old = {};
		if (part > 1)
		{
			// later parts add on top of part 1, which cleared the families; a part can still clear the families it
			// names in "clear" (bridge step index: a changed family is redone from its first step, which clears it)
			families.Clear();
			foreach (string pc : project.clear)
			{
				if (pc.Length() > 1 && pc.EndsWith("_") && !families.Contains(pc))
					families.Insert(pc);
			}
		}
		for (int i = api.GetEditorEntityCount() - 1; i >= 0 && !families.IsEmpty(); i--)
		{
			IEntitySource src = api.GetEditorEntity(i);
			if (!src || src.GetParent())
				continue;
			if (IsLocked(project.locked, src.GetName()))
				continue;
			foreach (string fam : families)
			{
				if (src.GetName().StartsWith(fam))
				{
					old.Insert(src);
					break;
				}
			}
		}
		// objects of the world taken over / removed in the web map: root entities at those origins
		for (int ri = api.GetEditorEntityCount() - 1; ri >= 0 && !project.remove.IsEmpty(); ri--)
		{
			IEntitySource rsrc = api.GetEditorEntity(ri);
			if (!rsrc || rsrc.GetParent() || old.Contains(rsrc))
				continue;
			IEntity ent = api.SourceToEntity(rsrc);
			if (!ent)
				continue;
			vector o = ent.GetOrigin();
			for (int k = 0; k + 1 < project.remove.Count(); k += 2)
			{
				if (Math.AbsFloat(o[0] - project.remove[k]) < 0.3 && Math.AbsFloat(o[2] - project.remove[k + 1]) < 0.3)
				{
					old.Insert(rsrc);
					break;
				}
			}
		}
		// one batch delete (one-by-one DeleteEntity crashed the Workbench, 2026-11-24), after renaming every target to
		// a unique name: the editor finds an entity by name inside its delete action, so sources sharing a name were
		// refused silently (668 on one send, PARCEL_ fences left floating at sea, 2026-11-26). See MG_WorldClean.
		int leftCount = MG_WorldClean.DeleteSources(api, old);
		if (leftCount > 0)
			Print(string.Format("[MapGen] %1 old object(s) refused by DeleteEntities (still in the world)", leftCount), LogLevel.WARNING);
		// names already in the world (locked work, other families): a new object never takes one of them
		set<string> taken = new set<string>();
		MG_WorldClean.RootNames(api, taken);

		// report of what was really built, line per shape / object, compared by the bridge with what was sent
		// S <id> <ok|FAIL> <points sent> <points built> <generator children>   E <id> <ok|FAIL> <x> <z>
		FileMode repMode = FileMode.WRITE;
		if (part > 1)
			repMode = FileMode.APPEND;
		FileHandle rep = FileIO.OpenFile("$profile:MapGen/built.txt", repMode);
		int created;
		s_aLabels.Clear();
		int nShapes = project.shapes.Count();
		int done;
		foreach (MG_ProjectShape shape : project.shapes)
		{
			done++;
			if (done % 50 == 0)
				Print(string.Format("[MapGen] progress: shapes %1/%2", done, nShapes), LogLevel.NORMAL);
			IEntitySource shapeMade = MG_ShapeBuilder.Create(api, shape.id, shape.points, shape.closed, shape.generator, shape.kind == "spline", shape.paramKeys, shape.paramValues, ShapeLayer(api, shape), shape.lift, shape.powerSource, shape.junctions, shape.perPoint);
			if (shapeMade)
			{
				created++;
				if (hide)
					api.SetEntityVisible(shapeMade, false, true);
				MG_WorldClean.MakeUnique(api, shapeMade, shape.id, taken);
			}
			if (rep)
			{
				int nPts = 0;
				int nKids = 0;
				string state = "FAIL";
				if (shapeMade)
				{
					state = "ok";
					BaseContainerList ptList = shapeMade.GetObjectArray("Points");
					if (ptList)
						nPts = ptList.Count();
					nKids = shapeMade.GetNumChildren();
				}
				rep.WriteLine(string.Format("S %1 %2 %3 %4 %5", shape.id, state, shape.points.Count() / 2, nPts, nKids));
			}
			Label(api, shape);
		}
		FlushLabels(api);

		int placed;
		int layer = -1;
		if (project.entities.Count() > 0)
			layer = Layer(api, "MG_RoadSigns");
		map<string, int> layerIds = new map<string, int>(); //!< MG_<layer> name -> id, created once
		int nEnts = project.entities.Count();
		int doneE;
		foreach (MG_ProjectEntity ent : project.entities)
		{
			doneE++;
			if (doneE % 200 == 0)
				Print(string.Format("[MapGen] progress: objects %1/%2", doneE, nEnts), LogLevel.NORMAL);
			string prefab = ent.prefab;
			if (!prefab.StartsWith("{"))
				prefab = Workbench.GetResourceName(prefab);
			vector pos = Vector(ent.x, 0, ent.z);
			pos[1] = api.GetTerrainSurfaceY(ent.x, ent.z);
			if (ent.ycm != 0)
				pos[1] = ent.ycm * 0.01;
			int entLayer = layer;
			if (ent.layer != "")
			{
				string layerName = "MG_" + ent.layer;
				if (!layerIds.Find(layerName, entLayer))
				{
					entLayer = Layer(api, layerName);
					layerIds.Set(layerName, entLayer);
				}
			}
			IEntitySource made = api.CreateEntity(prefab, ent.id, entLayer, null, pos, vector.Zero);
			if (rep)
			{
				string est = "FAIL";
				if (made)
					est = "ok";
				rep.WriteLine(string.Format("E %1 %2 %3 %4", ent.id, est, ent.x, ent.z));
			}
			if (made)
			{
				if (hide)
					api.SetEntityVisible(made, false, true);
				MG_WorldClean.MakeUnique(api, made, ent.id, taken);
				// the angles argument of CreateEntity is ignored here: set the yaw explicitly.
				// StaticModelEntity (e.g. eroded banks) has no "angles": it uses angleX/Y/Z
				float yawF = ent.yaw;
				if (ent.yawcd != 0)
					yawF = ent.yawcd * 0.01;
				string rot = "0 " + yawF.ToString() + " 0";
				if (ent.pitch != 0 || ent.roll != 0) // small props / fences tilted on the slope (web tool, SlopeAngles convention)
					rot = ent.pitch.ToString() + " " + yawF.ToString() + " " + ent.roll.ToString();
				if (ent.pitchcd != 0 || ent.rollcd != 0) // bridge deck on its common pitched line (web tool water.ts)
					rot = (ent.pitchcd * 0.01).ToString() + " " + yawF.ToString() + " " + (ent.rollcd * 0.01).ToString();
				if (ent.id.Contains("_BANK_")) // banks follow the slope; buildings stay upright (height sent by the site)
					rot = SlopeAngles(api, ent.x, ent.z, ent.yaw);
				api.SetVariableValue(made, null, "angles", rot);
				if (ent.scalepm > 0)
					api.SetVariableValue(made, null, "scale", (ent.scalepm * 0.001).ToString());
				// some prefabs (buildings) keep their height relative to the terrain: the live origin then
				// ends up at ground + asked. Measure the offset and store the height that lands on pos.
				IEntity placedEnt = api.SourceToEntity(made);
				if (placedEnt)
				{
					vector got = placedEnt.GetOrigin();
					float off = got[1] - pos[1];
					if (Math.AbsFloat(off) > 0.05)
						api.SetVariableValue(made, null, "coords", string.Format("%1 %2 %3", pos[0], pos[1] - off, pos[2]));
				}
				if (ent.id.StartsWith("SET_"))
				{
					// debug (floating houses): asked height vs what the source and the live entity hold
					vector coords;
					made.Get("coords", coords);
					vector org = "0 0 0";
					IEntity live = api.SourceToEntity(made);
					if (live)
						org = live.GetOrigin();
					IEntitySource par = made.GetParent();
					string parName = "none";
					if (par)
						parName = par.GetName();
					Print(string.Format("[MapGen] %1 ground %2 asked %3 coords %4 origin %5 parent %6 rot %7", ent.id, api.GetTerrainSurfaceY(ent.x, ent.z), pos[1], coords, org, parName, rot), LogLevel.NORMAL);
				}
				if (placed < 3 || ent.id.Contains("_BANK_") && placed % 20 == 0)
				{
					// debug: what the entity really holds after setting the yaw
					float ay;
					vector an;
					made.Get("angleY", ay);
					made.Get("angles", an);
					// heading of the river at that spot (nearest segment of its shape), same convention as yaw
					string river = "-";
					int cut = ent.id.IndexOf("_BANK_");
					if (cut > 0)
					{
						string rid = ent.id.Substring(0, cut);
						foreach (MG_ProjectShape rs : project.shapes)
						{
							if (rs.id != rid)
								continue;
							float bestD = 1e12;
							for (int q = 0; q + 3 < rs.points.Count(); q += 2)
							{
								float mx = (rs.points[q] + rs.points[q + 2]) * 0.5 - ent.x;
								float mz = (rs.points[q + 1] + rs.points[q + 3]) * 0.5 - ent.z;
								if (mx * mx + mz * mz < bestD)
								{
									bestD = mx * mx + mz * mz;
									float hd = Math.Atan2(rs.points[q + 2] - rs.points[q], rs.points[q + 3] - rs.points[q + 1]) * Math.RAD2DEG;
									river = string.Format("%1 heading %2 deg (segment %3)", rid, Math.Round(hd), q / 2);
								}
							}
						}
					}
					Print(string.Format("[MapGen] yaw check %1 (%2) at %3 %4: wanted %5, angleY %6, angles %7, river %8", ent.id, made.GetClassName(), ent.x, ent.z, ent.yaw, ay, an, river));
				}
				placed++;
			}
			else
				Print("[MapGen] cannot place " + ent.prefab, LogLevel.ERROR);
		}

		if (rep)
			rep.Close();
		string ff = SetFFBiome(api, project.ffBiome);
		if (ownsAction)
			api.EndEntityAction();
		if (save)
			ff += " saved: " + worldEditor.Save().ToString();

		return string.Format("project v%1: %7 old objects removed, %2/%3 shapes, %4/%5 objects from %6", project.version, created, project.shapes.Count(), placed, project.entities.Count(), projectFile, old.Count()) + ff;
	}
}

[WorkbenchPluginAttribute(name: "MapGen - Apply project", category: "MapGen", wbModules: { "WorldEditor" }, awesomeFontCode: 0xF56F)]
class MG_ApplyProjectPlugin : WorldEditorPlugin
{
	[Attribute("$profile:MapGen/mapgen.json", desc: "Project file written by the web tool")]
	protected string m_sProjectFile;

	//------------------------------------------------------------------------------------------------
	override void Run()
	{
		Print("[MapGen] " + MG_ProjectApplier.Apply(m_sProjectFile), LogLevel.NORMAL);
	}

	//------------------------------------------------------------------------------------------------
	override void Configure()
	{
		Workbench.ScriptDialog("MapGen apply project", "", this);
	}
}
#endif

//! "pitch yaw roll" that keeps `yaw` but lays the prefab flat on the terrain slope (banks).
//! Pitch/roll straight from the slope along the prefab's own axes, in the Math3D.MatrixToAngles convention
//! vanilla writes to "angles": positive pitch raises the +Z end, positive roll lowers the +X end.
string SlopeAngles(WorldEditorAPI api, float x, float z, float yaw)
{
	float d = 4;
	float r = yaw * Math.DEG2RAD;
	float fx = Math.Sin(r), fz = Math.Cos(r); // prefab +Z (towards the land)
	float sF = (api.GetTerrainSurfaceY(x + fx * d, z + fz * d) - api.GetTerrainSurfaceY(x - fx * d, z - fz * d)) / (2 * d);
	float sR = (api.GetTerrainSurfaceY(x + fz * d, z - fx * d) - api.GetTerrainSurfaceY(x - fz * d, z + fx * d)) / (2 * d);
	float pitch = Math.Atan2(sF, 1) * Math.RAD2DEG;
	float roll = -Math.Atan2(sR, 1) * Math.RAD2DEG;
	return pitch.ToString() + " " + yaw.ToString() + " " + roll.ToString();
}
