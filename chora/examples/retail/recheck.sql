-- 从坐标重新计算需求。网格和方案按 ID 去重。无需扩展。
DO $review$
DECLARE wrong integer;
BEGIN
 WITH points AS (
   SELECT id, longitude, latitude, true AS active FROM chora_demo_retail.retail_store
   UNION ALL
   SELECT id, longitude, latitude, false FROM chora_demo_retail.retail_candidate
 ), distances AS (
   SELECT g.id AS grid_id, p.id AS shop_id, p.active,
    2 * 6371008.8 * asin(sqrt(least(1.0,
     sin(radians(g.latitude-p.latitude)/2)^2
     + cos(radians(g.latitude))*cos(radians(p.latitude))*sin(radians(g.longitude-p.longitude)/2)^2))) AS meters
   FROM chora_demo_retail.retail_demand g CROSS JOIN points p
 ), nearest AS (
   SELECT grid_id, min(meters) AS meters FROM distances WHERE active GROUP BY grid_id
 ), expansions AS (
   SELECT m.plan_id, d.grid_id, count(*) AS hits
   FROM chora_demo_retail.retail_plan_site m JOIN chora_demo_retail.retail_plan p ON m.plan_id=p.id
   JOIN distances d ON m.candidate_id=d.shop_id AND NOT d.active AND d.meters<=p.radius_m GROUP BY m.plan_id,d.grid_id
 ), costs AS (
   SELECT m.plan_id,sum(c.rent_month) AS rent,count(*) AS shops,string_agg(c.id,'+' ORDER BY c.id COLLATE "C") AS codes
   FROM chora_demo_retail.retail_plan_site m JOIN chora_demo_retail.retail_candidate c ON m.candidate_id=c.id GROUP BY m.plan_id
 ), totals AS (
   SELECT p.id,sum(g.demand_day) AS total,
    sum(CASE WHEN n.meters<=p.radius_m OR e.hits>0 THEN g.demand_day ELSE 0 END) AS covered,
    sum(CASE WHEN n.meters>p.radius_m AND e.hits>0 THEN g.demand_day ELSE 0 END) AS gain,
    sum(CASE WHEN n.meters>p.radius_m AND e.hits=2 THEN g.demand_day ELSE 0 END) AS overlap
   FROM chora_demo_retail.retail_demand g JOIN nearest n ON n.grid_id=g.id CROSS JOIN chora_demo_retail.retail_plan p
   LEFT JOIN expansions e ON e.grid_id=g.id AND e.plan_id=p.id GROUP BY p.id
 ), ranking AS (
   SELECT p.id,row_number() OVER (PARTITION BY p.radius_m ORDER BY t.gain DESC, c.rent,c.codes COLLATE "C") AS seq
   FROM totals t JOIN chora_demo_retail.retail_plan p USING(id) JOIN costs c ON c.plan_id=t.id
   JOIN chora_demo_retail.retail_area a ON p.area_id=a.id
   WHERE c.rent<=a.budget_month AND c.shops BETWEEN 1 AND a.max_new
 ), exceptions AS (
   SELECT g.id FROM chora_demo_retail.retail_demand g JOIN nearest n ON g.id=n.grid_id JOIN chora_demo_retail.retail_area a ON g.area_id=a.id
   WHERE abs(g.nearest_m-n.meters)>0.000001 OR g.covered_base<>(n.meters<=a.base_radius_m)::int
   UNION ALL
   SELECT p.id FROM chora_demo_retail.retail_plan p JOIN totals t USING(id) LEFT JOIN ranking r USING(id)
   LEFT JOIN costs c ON p.id=c.plan_id JOIN chora_demo_retail.retail_area a ON a.id=p.area_id
   WHERE p.rank_no<>coalesce(r.seq,0) OR p.rent_month<>coalesce(c.rent,0) OR p.site_count<>coalesce(c.shops,0)
     OR p.site_codes<>coalesce(c.codes,'BASE') OR p.total_day<>t.total OR a.total_day<>t.total
     OR p.budget_month<>a.budget_month OR p.feasible<>(coalesce(c.rent,0)<=a.budget_month)::int
     OR p.gain_day<>t.gain OR p.overlap_day<>t.overlap OR p.covered_day<>t.covered OR p.blind_day<>t.total-t.covered
     OR abs(p.demand_pct - 100.0*t.covered/t.total)>1e-8
     OR abs(p.area_pct - 100*(1-p.blind_km2/a.area_km2))>1e-8
     OR (p.geometry::jsonb->>'type') NOT IN ('Polygon','MultiPolygon')
   UNION ALL
   SELECT c.id FROM chora_demo_retail.retail_candidate c JOIN chora_demo_retail.retail_area a ON a.id=c.area_id
   LEFT JOIN chora_demo_retail.retail_plan p ON p.site_codes=c.id AND p.radius_m=a.base_radius_m
   WHERE c.gain_day IS DISTINCT FROM p.gain_day
 )
 SELECT count(*) INTO wrong FROM exceptions;
 IF wrong<>0 THEN RAISE EXCEPTION '商业选址复算不一致，异常数 %',wrong; END IF;
END
$review$;
