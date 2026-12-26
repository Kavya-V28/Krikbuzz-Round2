import com.android.apksig.ApkSigner;
import com.android.apksig.ApkVerifier;
import java.io.*;
import java.security.*;
import java.security.cert.X509Certificate;
import java.util.*;

public class Sign {
    public static void main(String[] args) throws Exception {
        var store=KeyStore.getInstance("PKCS12");
        char[] pass=System.getenv("KRIK_ANDROID_SECRET").toCharArray();
        try (var input=new FileInputStream(args[0])) {store.load(input,pass);}
        var cert=(X509Certificate)store.getCertificate("krikbuzz");
        var key=(PrivateKey)store.getKey("krikbuzz",pass);
        Arrays.fill(pass,'\0');
        var config=new ApkSigner.SignerConfig.Builder("krikbuzz",key,List.of(cert)).build();
        File apk=new File(args[2]);
        new ApkSigner.Builder(List.of(config)).setInputApk(new File(args[1])).setOutputApk(apk)
            .setMinSdkVersion(26).setV1SigningEnabled(false).setV2SigningEnabled(true)
            .setV3SigningEnabled(true).setV4SigningEnabled(false).build().sign();
        var result=new ApkVerifier.Builder(apk).build().verify();
        if(!result.isVerified() || !result.isVerifiedUsingV2Scheme() || !result.isVerifiedUsingV3Scheme()
                || !result.getSignerCertificates().contains(cert))
            throw new SecurityException(result.getAllErrors().toString());
        System.out.println("APK verified with v2 and v3. Certificate SHA-256: "+
          HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(cert.getEncoded())));
    }
}