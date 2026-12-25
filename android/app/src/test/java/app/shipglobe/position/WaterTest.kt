package app.shipglobe.position

import app.shipglobe.position.Ground.LAND
import app.shipglobe.position.Ground.SHORE
import app.shipglobe.position.Ground.UNKNOWN
import app.shipglobe.position.Ground.WATER
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Test
import java.io.File
import java.nio.ByteBuffer

/** The middle of a cell, counted from the south-west corner of a tile. */
private fun cell(tile: Double, n: Int) = tile + (n + 0.5) / 3000

class WaterTest {
    @Test
    fun `knows water, and calls it land only where all around is land`() {
        // West of column 100 there is land, with a canal of one cell in row 50.
        val water = madeUpWater(10.0 to 20.0 to { row, column -> column >= 100 || row == 50 })
        val at = { row: Int, column: Int -> water.at(cell(10.0, row), cell(20.0, column)) }
        assertEquals(WATER, at(200, 100))
        assertEquals(WATER, at(200, 299))
        assertEquals(SHORE, at(200, 99))
        assertEquals(LAND, at(200, 98))
        assertEquals(WATER, at(50, 10))
        assertEquals(SHORE, at(49, 10))
        assertEquals(SHORE, at(51, 10))
        assertEquals(LAND, at(48, 10))
        assertEquals(LAND, at(52, 10))
    }

    @Test
    fun `looks into the next tile, and knows nothing where there is none`() {
        val water = madeUpWater(10.0 to 20.0 to { _, _ -> false }, 10.0 to 20.1 to { _, column -> column == 0 }, 10.1 to 20.0 to { _, _ -> false })
        assertEquals(SHORE, water.at(cell(10.0, 150), cell(20.0, 299)))
        assertEquals(LAND, water.at(cell(10.0, 150), cell(20.0, 298)))
        assertEquals(LAND, water.at(cell(10.0, 299), cell(20.0, 150)))
        assertEquals(UNKNOWN, water.at(cell(10.0, 0), cell(20.0, 150)))
        assertEquals(UNKNOWN, water.at(cell(10.0, 150), cell(20.0, 0)))
        assertEquals(UNKNOWN, water.at(9.95, 20.05))
    }

    @Test
    fun `knows whether a ship can be close by`() {
        val water = madeUpWater(10.0 to 20.0 to { _, column -> column >= 100 })
        assertTrue(water.near(cell(10.0, 150), cell(20.0, 200)))
        assertTrue("about 480 metres from the water", water.near(cell(10.0, 150), cell(20.0, 87)))
        assertFalse("about 700 metres from it", water.near(cell(10.0, 150), cell(20.0, 80)))
        assertFalse("no map", water.near(30.05, 20.05))
    }

    @Test
    fun `without a map of the port it knows only the open sea`() {
        val water = madeUpWater(openSea = { lat, lon -> lat < 0 && lon > 100 })
        assertEquals(WATER, water.at(-30.05, 150.05))
        assertTrue(water.openSea(-30.05, 150.05))
        assertEquals(UNKNOWN, water.at(30.05, 150.05))
        assertFalse(water.openSea(30.05, 150.05))
        assertEquals(UNKNOWN, water.at(-30.05, 99.95))
    }

    @Test
    fun `goes round the globe`() {
        val water = madeUpWater(-17.0 to 179.9 to { _, _ -> false }, -17.0 to -180.0 to { _, column -> column > 5 })
        assertEquals(LAND, water.at(cell(-17.0, 100), 180 - 0.5 / 3000))
        assertEquals(LAND, water.at(cell(-17.0, 100), 180 + 0.5 / 3000))
        assertEquals(WATER, water.at(cell(-17.0, 100), cell(-180.0, 6)))
        assertEquals(UNKNOWN, water.at(90.0, 0.0))
        assertEquals(UNKNOWN, water.at(-90.0, 180.0))
    }

    /** Made by npm run data:ports. */
    @Test
    fun `knows real harbours from real streets`() {
        val file = File("src/main/assets/water.bin")
        assumeTrue(file.exists())
        val water = Water(ByteBuffer.wrap(file.readBytes()))
        val wrong = PLACES.trim().lines().map { it.split(',').map(String::trim) }.mapNotNull { (name, lat, lon, expected) ->
            val found = water.at(lat.toDouble(), lon.toDouble())
            val fine = if (expected == "land") found == LAND else found == WATER || found == SHORE
            "$name is $found".takeUnless { fine }
        }
        assertEquals(emptyList<String>(), wrong)
    }
}

private const val PLACES = """
Houston ship channel at Deer Park, 29.7450, -95.1000, afloat
Houston ship channel at Shell, 29.7330, -95.1250, afloat
Houston ship channel at San Jacinto, 29.7655, -95.0800, afloat
Houston Center Street in Deer Park, 29.7050, -95.1236, land
Houston Highway 225, 29.7095, -95.1240, land
Houston Hobby airport, 29.6540, -95.2770, land
Rotterdam Europoort, 51.9500, 4.1200, afloat
Rotterdam Botlek 3e Petroleumhaven, 51.8880, 4.2900, afloat
Rotterdam Nieuwe Maas, 51.9000, 4.2900, afloat
Rotterdam Coolsingel, 51.9215, 4.4790, land
Rotterdam Spijkenisse centre, 51.8450, 4.3290, land
Singapore strait south of Jurong Island, 1.2300, 103.7500, afloat
Singapore Orchard Road, 1.3040, 103.8320, land
Singapore Jurong Point, 1.3395, 103.7065, land
Antwerp Kanaaldok, 51.3100, 4.3180, afloat
Antwerp Zandvliet lock, 51.3440, 4.2830, afloat
Antwerp Meir, 51.2180, 4.4080, land
Fujairah anchorage, 25.2200, 56.4500, afloat
Fujairah oil tanker terminals, 25.1890, 56.3690, afloat
Fujairah city centre, 25.1230, 56.3350, land
"""
