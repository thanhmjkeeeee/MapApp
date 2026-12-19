package org.junit;
import java.util.Arrays;
import java.util.Objects;
public class Assert {
  public static void fail(String m) { throw new AssertionError(m); }
  public static void assertTrue(String m, boolean c) { if (!c) fail(m); }
  public static void assertTrue(boolean c) { assertTrue("expected true", c); }
  public static void assertFalse(String m, boolean c) { if (c) fail(m); }
  public static void assertFalse(boolean c) { assertFalse("expected false", c); }
  public static void assertNotNull(String m, Object o) { if (o == null) fail(m); }
  public static void assertNotNull(Object o) { assertNotNull("expected non-null", o); }
  public static void assertNull(String m, Object o) { if (o != null) fail(m + ": " + o); }
  public static void assertNull(Object o) { assertNull("expected null", o); }
  public static void assertEquals(String m, Object e, Object a) { if (!Objects.equals(e, a)) fail((m == null ? "" : m + " ") + "expected:<" + e + "> but was:<" + a + ">"); }
  public static void assertEquals(Object e, Object a) { assertEquals(null, e, a); }
  public static void assertEquals(String m, long e, long a) { if (e != a) fail((m == null ? "" : m + " ") + "expected:<" + e + "> but was:<" + a + ">"); }
  public static void assertEquals(long e, long a) { assertEquals(null, e, a); }
  public static void assertEquals(String m, double e, double a, double d) { if (!(Math.abs(e - a) <= d)) fail((m == null ? "" : m + " ") + "expected:<" + e + "> but was:<" + a + ">"); }
  public static void assertEquals(double e, double a, double d) { assertEquals(null, e, a, d); }
  public static void assertArrayEquals(String m, Object[] e, Object[] a) { if (!Arrays.deepEquals(e, a)) fail((m == null ? "" : m + " ") + "arrays differ: " + Arrays.deepToString(e) + " vs " + Arrays.deepToString(a)); }
  public static void assertArrayEquals(Object[] e, Object[] a) { assertArrayEquals(null, e, a); }
  public static void assertArrayEquals(String m, int[] e, int[] a) { if (!Arrays.equals(e, a)) fail((m == null ? "" : m + " ") + "arrays differ: " + Arrays.toString(e) + " vs " + Arrays.toString(a)); }
  public static void assertArrayEquals(int[] e, int[] a) { assertArrayEquals(null, e, a); }
  public static void assertArrayEquals(String m, double[] e, double[] a, double d) { if (e.length != a.length) fail(m + " length"); for (int i = 0; i < e.length; i++) assertEquals(m, e[i], a[i], d); }
  public static void assertArrayEquals(double[] e, double[] a, double d) { assertArrayEquals(null, e, a, d); }
}
