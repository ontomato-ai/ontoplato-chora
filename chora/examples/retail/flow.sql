-- Increment for the validated demo only. Run inside a transaction after the six-table audit.
-- The scope is the selected sample scenario. Recompute from coordinates, never allocate ties by row order.
DO $guard$
BEGIN
 IF obj_description('chora_demo_retail'::regnamespace,'pg_namespace') IS DISTINCT FROM 'sample-domain / retail demo v1 / 2026-12-14'
 OR NOT EXISTS (SELECT FROM chora_demo_retail.retail_plan WHERE id='R800_BH' AND radius_m=800 AND feasible=1) THEN
    RAISE EXCEPTION '商业选址样例或方案不匹配';
 END IF;
END $guard$;

CREATE VIEW chora_demo_retail.retail_flow WITH (security_invoker=true) AS
WITH selected AS (
 SELECT id,area_id,radius_m FROM chora_demo_retail.retail_plan WHERE id='R800_BH'
), points AS (
 SELECT p.id AS plan_id,p.area_id,p.radius_m,s.id,s.name,s.longitude,s.latitude,true AS existing
 FROM selected p JOIN chora_demo_retail.retail_store s ON s.area_id=p.area_id
 UNION ALL
 SELECT p.id,p.area_id,p.radius_m,c.id,c.name,c.longitude,c.latitude,false
 FROM selected p JOIN chora_demo_retail.retail_plan_site m ON m.plan_id=p.id
 JOIN chora_demo_retail.retail_candidate c ON c.id=m.candidate_id AND c.area_id=p.area_id
), distances AS (
 SELECT p.plan_id,g.id AS grid_id,p.id AS site_id,p.name AS site_name,
   g.longitude,g.latitude,p.longitude AS target_longitude,p.latitude AS target_latitude,
   g.demand_day,p.existing,p.radius_m,
   2*6371008.8*asin(sqrt(least(1.0,sin(radians(g.latitude-p.latitude)/2)^2
    +cos(radians(g.latitude))*cos(radians(p.latitude))*sin(radians(g.longitude-p.longitude)/2)^2))) AS meters
 FROM points p JOIN chora_demo_retail.retail_demand g ON g.area_id=p.area_id
), ranked AS (
 SELECT *, min(meters) FILTER (WHERE existing) OVER w AS old_m,
           min(meters) FILTER (WHERE NOT existing) OVER w AS new_m
 FROM distances WINDOW w AS (PARTITION BY plan_id,grid_id)
)
SELECT plan_id||'_'||grid_id AS id,grid_id||' → '||site_id||' '||site_name AS name,
 plan_id,grid_id,site_id,site_name,longitude,latitude,target_longitude,target_latitude,demand_day,
 round(meters::numeric,2)::double precision AS distance_m
FROM ranked WHERE NOT existing AND old_m>radius_m AND meters=new_m AND new_m<=radius_m;

COMMENT ON VIEW chora_demo_retail.retail_flow IS 'sample-domain / R800_BH / simulated incremental service / 2026-12-15';
REVOKE ALL ON chora_demo_retail.retail_flow FROM PUBLIC;
GRANT SELECT ON chora_demo_retail.retail_flow TO chora_demo_retail_reader;
DO $check$
BEGIN
 IF (SELECT count(*)<>count(DISTINCT grid_id) OR sum(demand_day) IS DISTINCT FROM
     (SELECT gain_day FROM chora_demo_retail.retail_plan WHERE id='R800_BH') FROM chora_demo_retail.retail_flow) THEN
   RAISE EXCEPTION '存在并列网点或新增需求和方案不一致，停止接入';
 END IF;
END $check$;
