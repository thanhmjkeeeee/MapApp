import java.lang.reflect.Method;
public class Runner {
  public static void main(String[] args) throws Exception {
    int ok = 0, bad = 0;
    for (String cn : args) {
      Class<?> c = Class.forName(cn);
      for (Method m : c.getDeclaredMethods()) {
        if (m.getAnnotation(org.junit.Test.class) == null) continue;
        Object o = c.getDeclaredConstructor().newInstance();
        for (Method b : c.getDeclaredMethods()) if (b.getAnnotation(org.junit.Before.class) != null) b.invoke(o);
        try { m.invoke(o); ok++; System.out.println("ok   " + m.getName()); }
        catch (java.lang.reflect.InvocationTargetException e) { bad++; Throwable t = e.getCause(); String s = String.valueOf(t); System.out.println("FAIL " + m.getName() + ": " + (s.length() > 600 ? s.substring(0, 600) : s)); StackTraceElement[] st = t.getStackTrace(); for (int i = 0; i < Math.min(4, st.length); i++) System.out.println("       at " + st[i]); }
      }
    }
    System.out.println("tests " + (ok + bad) + ", pass " + ok + ", fail " + bad);
    System.exit(bad == 0 ? 0 : 1);
  }
}
