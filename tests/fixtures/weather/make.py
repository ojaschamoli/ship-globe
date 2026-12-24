"""Makes the tiny forecast files for the tests. Run: pip install omfiles numpy && python make.py

Real files have cells of a quarter degree in blocks of 32 x 32. These have cells of two degrees in
blocks of 4 x 4, so a block is 8 degrees in both. The wind is the place itself: its eastward part is
the longitude and its northward part the latitude of the cell, so a wrong cell shows at once.
"""

from pathlib import Path

import numpy as np
from omfiles import OmFileWriter

HERE = Path(__file__).parent


def write(name, fields):
    writer = OmFileWriter(str(HERE / name), metadata_placement="tail")
    children = [
        writer.write_array(data.astype(np.float32), chunks=[4, 4], scale_factor=scale, add_offset=0.0, compression="pfor_delta_2d", name=field)
        for field, (data, scale) in fields.items()
    ]
    writer.close(writer.write_group(name="", children=children))
    print(name, (HERE / name).stat().st_size, "bytes")


def place(lat0, lat_step, rows, lon0):
    lat = lat0 + lat_step * np.arange(rows)
    lon = lon0 + 2.0 * np.arange(180)
    return np.meshgrid(lon, lat)


# Most models: from pole to pole, first column at 180 west. East of 100 east there are no waves (written as 0).
lon, lat = place(-90, 2, 91, -180)
sea = lon < 100
write("regular.om", {
    "wind_u_component_10m": (lon, 10),
    "wind_v_component_10m": (lat, 10),
    "wind_gusts_10m": (np.abs(lon), 10),
    "precipitation": (np.where(lat > 0, 3.0, -0.1), 10),
    "cloud_cover": (np.full_like(lon, 50), 1),
    "cloud_cover_low": (np.full_like(lon, 100), 1),
    "cloud_cover_mid": (np.zeros_like(lon), 1),
    "cloud_cover_high": (np.zeros_like(lon), 1),
    "pressure_msl": (1000 + lat / 10, 10),
    "temperature_2m": (lat / 2, 20),
    "wave_height": (np.where(sea, 2.0, 0.0), 50),
    "wave_direction": (np.where(sea, 270.0, 0.0), 1),
    "wave_period": (np.where(sea, 8.0, 0.0), 20),
    "swell_wave_height": (np.where(sea & (lat > -40), 1.0, 0.0), 50),
    "swell_wave_direction": (np.where(sea & (lat > -40), 180.0, 0.0), 1),
    "swell_wave_period": (np.where(sea & (lat > -40), 12.0, 0.0), 20),
})

# Ocean currents: cells that begin half a step further, from 78 south, and nothing on land (40 to 60 west).
lon, lat = place(-77, 2, 85, -179)
land = (lon > -60) & (lon < -40)
write("ocean.om", {
    "ocean_u_current": (np.where(land, np.nan, lon), 20),
    "ocean_v_current": (np.where(land, np.nan, lat), 20),
    "sea_surface_temperature": (np.where(land, np.nan, lat / 4), 20),
})

# The fine American model: its rows stop a little short of the poles.
lon, lat = place(-89.912125, 2 * 89.912125 / 89, 90, -180)
write("fine.om", {
    "wind_u_component_10m": (lon, 10),
    "wind_v_component_10m": (lat, 10),
    "precipitation": (np.full_like(lon, 2), 10),
    "cloud_cover": (np.full_like(lon, 80), 1),
    "temperature_2m": (lat / 2, 20),
})
