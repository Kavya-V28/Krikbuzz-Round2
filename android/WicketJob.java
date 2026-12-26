package in.krikbuzz.roundtwo;

import android.app.*;
import android.app.job.*;
import android.content.*;
import android.util.JsonReader;
import java.io.*;
import java.net.*;
import java.util.concurrent.*;
import javax.net.ssl.HttpsURLConnection;

/** One cursor shared by live WebView signals and scheduled background checks. */
public final class WicketJob extends JobService {
    private static final String CHANNEL="wickets";
    private static final int JOB=741;
    private static final ExecutorService worker=Executors.newSingleThreadExecutor();
    private volatile Future<?> running;
    private static SharedPreferences prefs(Context c){
        return c.getSharedPreferences(CHANNEL,MODE_PRIVATE);
    }
    static boolean allowed(Context c){
        NotificationManager nm=c.getSystemService(NotificationManager.class);
        NotificationChannel ch=nm.getNotificationChannel(CHANNEL);
        return nm.areNotificationsEnabled() && (ch==null || ch.getImportance()!=0);
    }
    static boolean enabled(Context c,String origin){
        return !origin.isEmpty() && origin.equals(prefs(c).getString("origin","")) && allowed(c);
    }
    static void enable(Context c,String origin,long seq){
        NotificationManager nm=c.getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel(CHANNEL,"Wicket alerts",NotificationManager.IMPORTANCE_HIGH));
        JobInfo job=new JobInfo.Builder(JOB,new ComponentName(c,WicketJob.class))
            .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPersisted(true)
            .setPeriodic(15*60*1000L).build();
        if(c.getSystemService(JobScheduler.class).schedule(job)==JobScheduler.RESULT_SUCCESS){
            prefs(c).edit().putString("origin",origin).putLong("seq",seq).apply();
            test(c,origin);
        }
    }
    static void disable(Context c){
        prefs(c).edit().clear().apply();
        c.getSystemService(JobScheduler.class).cancel(JOB);
        c.getSystemService(NotificationManager.class).cancelAll();
    }
    static void test(Context c,String origin){
        if(enabled(c,origin)) show(c,1,"Krikbuzz Live","Test notification. Wicket alerts are enabled.");
    }
    private static void show(Context c,int id,String title,String body){
        Intent open=new Intent(c,MatchActivity.class).setAction("wicket")
            .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent tap=PendingIntent.getActivity(c,0,open,PendingIntent.FLAG_IMMUTABLE);
        Notification n=new Notification.Builder(c,CHANNEL)
            .setSmallIcon(android.R.drawable.ic_dialog_info).setContentTitle(title)
            .setContentText(body).setStyle(new Notification.BigTextStyle().bigText(body))
            .setContentIntent(tap).setAutoCancel(true).build();
        c.getSystemService(NotificationManager.class).notify(id,n);
    }
    static void sync(Context c,String origin){
        if(enabled(c,origin)) worker.submit(()->check(c,origin));
    }
    private static void check(Context c,String origin){
        if(!enabled(c,origin))return;
        SharedPreferences store=prefs(c);
        long since=store.getLong("seq",0),last=since;
        int wickets=0;
        String detail="";
        HttpsURLConnection conn=null;
        try{
            conn=(HttpsURLConnection)new URL(origin+"/api/matches/demo/balls?since="+since).openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(8000);
            conn.setReadTimeout(10000);
            conn.setUseCaches(false);
            if(conn.getResponseCode()!=200)return;
            try(JsonReader r=new JsonReader(new InputStreamReader(conn.getInputStream(),"UTF-8"))){
                r.beginObject();
                if(!"balls".equals(r.nextName()))return;
                r.beginArray();
                while(r.hasNext()){
                    if(Thread.currentThread().isInterrupted())return;
                    long seq=-1;
                    boolean wicket=false;
                    String batter="";
                    r.beginObject();
                    while(r.hasNext()){
                        switch(r.nextName()){
                            case "seq": seq=r.nextLong(); break;
                            case "wicket": wicket=r.nextBoolean(); break;
                            case "batter": batter=r.nextString(); break;
                            default: r.skipValue();
                        }
                    }
                    r.endObject();
                    if(seq!=last+1)return;
                    last=seq;
                    if(wicket){
                        wickets++;
                        detail=batter+" out on ball #"+seq;
                    }
                }
                r.endArray();
                r.endObject();
            }
            if(Thread.currentThread().isInterrupted() || !enabled(c,origin) || store.getLong("seq",-1)!=since)return;
            if(wickets>0)show(c,2,wickets==1?"Wicket!":wickets+" wickets since last check",detail);
            store.edit().putLong("seq",last).apply();
        }catch(IOException | RuntimeException ignored){
            // Keep the previous cursor on network, parsing or notification failure.
        }finally{if(conn!=null)conn.disconnect();}
    }
    @Override public boolean onStartJob(JobParameters params){
        String origin=prefs(this).getString("origin","");
        running=worker.submit(()->{
            check(this,origin);
            if(!Thread.currentThread().isInterrupted())jobFinished(params,false);
        });
        return true;
    }
    @Override public boolean onStopJob(JobParameters params){
        if(running!=null)running.cancel(true);
        return true;
    }
}
