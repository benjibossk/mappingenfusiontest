#ifdef WORKBENCH
//! NET API entry point "MG_PlayCamera" {x,z,height,yaw,pitch,fov}: during Play, puts a free camera at (x, z),
//! height metres above the highest surface under it (terrain or object top, traced), same yaw/pitch convention as
//! MG_SetCamera. In edit mode it only answers the heights (probe). Reply: ground (terrain), top (traced surface), y used.
class MG_PlayCameraRequest : JsonApiStruct
{
	float x;
	float z;
	float height;
	float yaw;
	float pitch;
	float fov;

	void MG_PlayCameraRequest()
	{
		RegV("x");
		RegV("z");
		RegV("height");
		RegV("yaw");
		RegV("pitch");
		RegV("fov");
	}
}

class MG_PlayCameraResponse : JsonApiStruct
{
	bool ok;
	bool play;
	float ground;
	float top;
	float sea;
	float y;
	string message;

	void MG_PlayCameraResponse()
	{
		RegV("ok");
		RegV("play");
		RegV("ground");
		RegV("top");
		RegV("sea");
		RegV("y");
		RegV("message");
	}
}

class MG_PlayCamera : NetApiHandler
{
	protected static CameraBase s_Cam;

	override JsonApiStruct GetRequest()
	{
		return new MG_PlayCameraRequest();
	}

	override JsonApiStruct GetResponse(JsonApiStruct request)
	{
		MG_PlayCameraRequest req = MG_PlayCameraRequest.Cast(request);
		MG_PlayCameraResponse resp = new MG_PlayCameraResponse();
		resp.ok = false;
		WorldEditor we = Workbench.GetModule(WorldEditor);
		WorldEditorAPI api;
		if (we)
			api = we.GetApi();
		BaseWorld world;
		if (api && api.IsGameMode() && GetGame())
		{
			resp.play = true;
			world = GetGame().GetWorld();
		}
		else if (api)
			world = api.GetWorld();
		if (!world)
		{
			resp.message = "no world";
			return resp;
		}

		resp.ground = world.GetSurfaceY(req.x, req.z);
		resp.sea = world.GetOceanBaseHeight();
		resp.top = resp.ground;
		TraceParam tp = new TraceParam();
		tp.Start = Vector(req.x, resp.ground + 300, req.z);
		tp.End = Vector(req.x, resp.ground - 1, req.z);
		tp.Flags = TraceFlags.WORLD | TraceFlags.ENTS;
		float f = world.TraceMove(tp, null);
		if (f < 1)
			resp.top = tp.Start[1] + (tp.End[1] - tp.Start[1]) * f;
		float base = Math.Max(resp.top, resp.sea);
		resp.y = base + req.height;

		if (!resp.play)
		{
			resp.ok = true;
			resp.message = "edit mode: heights only";
			return resp;
		}

		CameraManager cm = GetGame().GetCameraManager();
		if (!cm)
		{
			resp.message = "no camera manager";
			return resp;
		}
		if (!s_Cam || s_Cam.GetWorld() != world)
		{
			EntitySpawnParams sp = new EntitySpawnParams();
			sp.TransformMode = ETransformMode.WORLD;
			s_Cam = CameraBase.Cast(GetGame().SpawnEntity(CameraBase, world, sp));
		}
		if (!s_Cam)
		{
			resp.message = "camera spawn failed";
			return resp;
		}

		float yr = req.yaw * Math.DEG2RAD;
		float pr = req.pitch * Math.DEG2RAD;
		vector fwd = Vector(Math.Sin(yr) * Math.Cos(pr), Math.Sin(pr), Math.Cos(yr) * Math.Cos(pr));
		vector right = (vector.Up * fwd).Normalized();
		vector up = (fwd * right).Normalized();
		vector mat[4];
		mat[0] = right;
		mat[1] = up;
		mat[2] = fwd;
		mat[3] = Vector(req.x, resp.y, req.z);
		s_Cam.SetWorldTransform(mat);
		if (req.fov > 1)
			s_Cam.SetVerticalFOV(req.fov);
		s_Cam.SetFarPlane(6000);
		cm.SetCamera(s_Cam);
		Print(string.Format("[MapGen] play camera X %1 Y %2 Z %3 yaw %4 pitch %5 (ground %6 top %7 sea %8)", req.x, resp.y, req.z, req.yaw, req.pitch, resp.ground, resp.top, resp.sea), LogLevel.NORMAL);
		resp.ok = true;
		return resp;
	}
}
#endif
