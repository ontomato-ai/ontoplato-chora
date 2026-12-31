"""Extract one mid-year WUP projection from the UN CSV download."""
import csv
import gzip
import json
from pathlib import Path

def extract(source: Path, year: int) -> list[list[object]]:
    records: list[list[object]] = []
    with gzip.open(source, 'rt', encoding='utf-8-sig') as stream:
        for row in csv.DictReader(stream):
            if row['ISO3_Code'] not in {'CHN', 'HKG', 'MAC', 'TWN'} or int(row['Year']) != year:
                continue
            x = round(float(row['PWCent_Longitude']), 5)
            y = round(float(row['PWCent_Latitude']), 5)
            records.append([row['City_Code'], row['City_Name'], x, y,
                            round(float(row['Pop']) * 1000), float(row['AREA_km2']),
                            row['Pop_plausibility']])
    return records

if __name__ == '__main__':
    data = extract(Path('WUP2025-DB-DEGURBA-Cities-Population-Surface-Data.csv.gz'), 2026)
    Path('c.json').write_text(json.dumps(data), encoding='utf-8')
