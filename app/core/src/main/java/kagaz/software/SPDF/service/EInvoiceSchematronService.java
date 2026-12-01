package kagaz.software.SPDF.service;

import java.io.IOException;
import java.io.InputStream;
import java.io.StringReader;
import java.io.StringWriter;
import java.util.ArrayList;
import java.util.List;

import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilderFactory;
import javax.xml.parsers.ParserConfigurationException;
import javax.xml.parsers.SAXParserFactory;
import javax.xml.transform.Templates;
import javax.xml.transform.Transformer;
import javax.xml.transform.TransformerException;
import javax.xml.transform.TransformerFactory;
import javax.xml.transform.sax.SAXSource;
import javax.xml.transform.stream.StreamResult;
import javax.xml.transform.stream.StreamSource;

import org.springframework.stereotype.Service;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;
import org.xml.sax.InputSource;
import org.xml.sax.SAXException;
import org.xml.sax.XMLReader;

/**
 * Validates a UN/CEFACT Cross Industry Invoice against the official EN 16931 rules by running the
 * unmodified CEN validation stylesheet (see einvoice/README.txt) and reading its SVRL report.
 *
 * <p>Covers the EN 16931 business rules only. Syntax-binding and national extension rules
 * (XRechnung, Factur-X profile checks) are separate artefacts and are not run.
 */
@Service
public class EInvoiceSchematronService {

    private static final String STYLESHEET = "/einvoice/EN16931-CII-validation.xslt";
    private static final String SVRL = "http://purl.oclc.org/dsdl/svrl";

    /** One failed rule. flag is "fatal" or "warning". */
    public record Finding(String id, String flag, String message, String location) {}

    public record Result(boolean valid, List<Finding> errors, List<Finding> warnings) {}

    private volatile Templates templates;

    /**
     * @param xml the invoice document
     * @throws IllegalArgumentException when xml is not well-formed XML
     */
    public Result validate(InputStream xml) throws IOException {
        String svrl;
        try {
            Transformer transformer = templates().newTransformer();
            StringWriter out = new StringWriter();
            transformer.transform(new SAXSource(hardenedReader(), new InputSource(xml)), new StreamResult(out));
            svrl = out.toString();
        } catch (TransformerException e) {
            throw new IllegalArgumentException("The file is not a readable XML invoice: " + e.getMessage(), e);
        } catch (SAXException | ParserConfigurationException e) {
            throw new IOException("XML parser could not be configured", e);
        }
        return parseSvrl(svrl);
    }

    private Templates templates() throws IOException {
        Templates t = templates;
        if (t == null) {
            synchronized (this) {
                if (templates == null) {
                    try (InputStream in = EInvoiceSchematronService.class.getResourceAsStream(STYLESHEET)) {
                        if (in == null) {
                            throw new IOException("EN 16931 stylesheet is missing from the application");
                        }
                        TransformerFactory factory = new net.sf.saxon.TransformerFactoryImpl();
                        factory.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
                        templates = factory.newTemplates(new StreamSource(in));
                    } catch (TransformerException e) {
                        throw new IOException("EN 16931 stylesheet could not be compiled", e);
                    }
                }
                t = templates;
            }
        }
        return t;
    }

    /** Uploaded XML is untrusted: no DTDs, no external entities. */
    private static XMLReader hardenedReader() throws SAXException, ParserConfigurationException {
        SAXParserFactory factory = SAXParserFactory.newInstance();
        factory.setNamespaceAware(true);
        factory.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
        factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
        return factory.newSAXParser().getXMLReader();
    }

    static Result parseSvrl(String svrl) throws IOException {
        try {
            DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
            factory.setNamespaceAware(true);
            factory.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
            factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
            Document doc = factory.newDocumentBuilder().parse(new InputSource(new StringReader(svrl)));
            List<Finding> errors = new ArrayList<>();
            List<Finding> warnings = new ArrayList<>();
            NodeList failed = doc.getElementsByTagNameNS(SVRL, "failed-assert");
            for (int i = 0; i < failed.getLength(); i++) {
                Element e = (Element) failed.item(i);
                NodeList text = e.getElementsByTagNameNS(SVRL, "text");
                Finding f =
                        new Finding(
                                e.getAttribute("id"),
                                e.getAttribute("flag"),
                                text.getLength() > 0 ? text.item(0).getTextContent().trim() : "",
                                e.getAttribute("location"));
                ("warning".equals(f.flag()) ? warnings : errors).add(f);
            }
            return new Result(errors.isEmpty(), errors, warnings);
        } catch (ParserConfigurationException | SAXException e) {
            throw new IOException("Validation report could not be read", e);
        }
    }
}
