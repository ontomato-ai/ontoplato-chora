-- Increment after flow.sql. Caller owns the transaction and verifies the original view digest.
DO $guard$
BEGIN
 IF obj_description('chora_demo_retail'::regnamespace,'pg_namespace') IS DISTINCT FROM 'sample-domain / retail demo v1 / 2026-12-14'
 OR obj_description('chora_demo_retail.retail_flow'::regclass,'pg_class') IS DISTINCT FROM 'sample-domain / R800_BH / simulated incremental service / 2026-12-15'
 OR (SELECT count(*) FROM chora_demo_retail.retail_plan) <> 111 THEN
   RAISE EXCEPTION '商圈样例版本或流向视图不匹配';
 END IF;
END $guard$;

-- Reuse the same distances across scenarios. Compare full metres, round only for display.
CREATE OR REPLACE VIEW chora_demo_retail.retail_flow WITH (security_invoker=true) AS
WITH points AS (
 SELECT area_id,id,name,longitude,latitude,true AS existing FROM chora_demo_retail.retail_store
 UNION ALL
 SELECT area_id,id,name,longitude,latitude,false FROM chora_demo_retail.retail_candidate
), distances AS MATERIALIZED (
 SELECT p.area_id,g.id AS grid_id,p.id AS site_id,p.name AS site_name,
   g.longitude,g.latitude,p.longitude AS target_longitude,p.latitude AS target_latitude,
   g.demand_day,p.existing,
   2*6371008.8*asin(sqrt(least(1.0,sin(radians(g.latitude-p.latitude)/2)^2
    +cos(radians(g.latitude))*cos(radians(p.latitude))*sin(radians(g.longitude-p.longitude)/2)^2))) AS meters
 FROM points p JOIN chora_demo_retail.retail_demand g ON g.area_id=p.area_id
), baseline AS (
 SELECT area_id,grid_id,min(meters) AS old_m FROM distances WHERE existing GROUP BY area_id,grid_id
), ranked AS (
 SELECT p.id AS plan_id,d.*,min(d.meters) OVER (PARTITION BY p.id,d.grid_id) AS new_m
 FROM chora_demo_retail.retail_plan p
 JOIN chora_demo_retail.retail_plan_site m ON m.plan_id=p.id
 JOIN distances d ON NOT d.existing AND d.area_id=p.area_id AND d.site_id=m.candidate_id
 JOIN baseline b ON b.area_id=d.area_id AND b.grid_id=d.grid_id
 WHERE b.old_m>p.radius_m AND d.meters<=p.radius_m
)
SELECT plan_id||'_'||grid_id AS id,grid_id||' → '||site_id||' '||site_name AS name,
 plan_id,grid_id,site_id,site_name,longitude,latitude,target_longitude,target_latitude,demand_day,
 round(meters::numeric,2)::double precision AS distance_m
FROM ranked WHERE meters=new_m;

COMMENT ON VIEW chora_demo_retail.retail_flow IS 'sample-domain / all plans / simulated incremental service / 2026-12-15';
DO $check$
BEGIN
 IF EXISTS (
   SELECT p.id FROM chora_demo_retail.retail_plan p
   LEFT JOIN chora_demo_retail.retail_flow f ON f.plan_id=p.id
   GROUP BY p.id,p.gain_day
   HAVING count(f.id)<>count(DISTINCT f.grid_id) OR coalesce(sum(f.demand_day),0) IS DISTINCT FROM p.gain_day
 ) THEN
   RAISE EXCEPTION '存在并列最近网点、重复网格或新增需求不一致';
 END IF;
END $check$;
