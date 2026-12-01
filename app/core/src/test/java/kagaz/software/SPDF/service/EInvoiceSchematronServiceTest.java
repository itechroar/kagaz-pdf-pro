package kagaz.software.SPDF.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.List;

import org.junit.jupiter.api.Test;

class EInvoiceSchematronServiceTest {

    private final EInvoiceSchematronService service = new EInvoiceSchematronService();

    private static InputStream resource(String name) {
        return EInvoiceSchematronServiceTest.class.getResourceAsStream("/einvoice/" + name);
    }

    @Test
    void invoiceFromTheBrowserToolPassesTheOfficialRules() throws Exception {
        EInvoiceSchematronService.Result result = service.validate(resource("valid-cii.xml"));
        assertTrue(result.valid(), () -> "Unexpected failures: " + result.errors());
        assertEquals(List.of(), result.errors());
    }

    @Test
    void wrongTotalsAreReportedByRuleId() throws Exception {
        EInvoiceSchematronService.Result result = service.validate(resource("bad-totals-cii.xml"));
        assertTrue(!result.valid());
        List<String> ids = result.errors().stream().map(EInvoiceSchematronService.Finding::id).toList();
        assertTrue(ids.contains("BR-CO-15"), "Expected BR-CO-15, got " + ids);
    }

    @Test
    void doctypeDeclarationsAreRefused() {
        String xxe = "<?xml version=\"1.0\"?><!DOCTYPE x [<!ENTITY e SYSTEM \"file:///etc/passwd\">]><x>&e;</x>";
        assertThrows(
                IllegalArgumentException.class,
                () -> service.validate(new ByteArrayInputStream(xxe.getBytes(StandardCharsets.UTF_8))));
    }

    @Test
    void notXmlIsRejectedAsBadInput() {
        assertThrows(
                IllegalArgumentException.class,
                () -> service.validate(new ByteArrayInputStream("hello".getBytes(StandardCharsets.UTF_8))));
    }
}
