using System.Text;
using System.Text.Json;
using EvGrid.DsaEngine.Benchmarks;
using EvGrid.DsaEngine.Models;
using EvGrid.DsaEngine.Services;

Console.InputEncoding = Encoding.UTF8;
Console.OutputEncoding = Encoding.UTF8;

var dispatcher = new EngineDispatcher();

if (args.Any(a => string.Equals(a, "--benchmark", StringComparison.OrdinalIgnoreCase)))
{
    var iterations = 10;
    for (var i = 0; i < args.Length - 1; i++)
    {
        if (args[i] == "--iterations" && int.TryParse(args[i + 1], out var parsed))
        {
            iterations = parsed;
        }
    }
    var report = BenchmarkRunner.RunAll(iterations: iterations, seed: 42);
    Console.WriteLine(JsonSerializer.Serialize(report, EngineJsonContext.Default.BenchmarkReportDto));
    return 0;
}

if (args.Any(a => string.Equals(a, "--worker", StringComparison.OrdinalIgnoreCase)))
{
    string? line;
    while ((line = Console.ReadLine()) is not null)
    {
        line = line.TrimStart('\uFEFF');
        if (string.IsNullOrWhiteSpace(line))
        {
            continue;
        }

        EngineResponse response;
        try
        {
            var req = JsonSerializer.Deserialize(line, EngineJsonContext.Default.EngineRequest);
            response = req is null
                ? new EngineResponse { Success = false, Error = "Empty or null request payload." }
                : dispatcher.Handle(req);
        }
        catch (JsonException jex)
        {
            response = new EngineResponse
            {
                Success = false,
                Error = $"Invalid JSON request: {jex.Message}"
            };
        }
        catch (Exception ex)
        {
            response = new EngineResponse
            {
                Success = false,
                Error = $"Unhandled engine error: {ex.Message}"
            };
        }

        Console.WriteLine(JsonSerializer.Serialize(response, EngineJsonContext.Default.EngineResponse));
        Console.Out.Flush();
    }
    return 0;
}

// Single-shot mode: read complete stdin payload, execute once, write JSON response.
var input = Console.In.ReadToEnd().TrimStart('\uFEFF');
if (string.IsNullOrWhiteSpace(input))
{
    var err = new EngineResponse { Success = false, Error = "No JSON input received on stdin." };
    Console.WriteLine(JsonSerializer.Serialize(err, EngineJsonContext.Default.EngineResponse));
    return 1;
}

try
{
    var req = JsonSerializer.Deserialize(input, EngineJsonContext.Default.EngineRequest);
    var res = req is null
        ? new EngineResponse { Success = false, Error = "Null request payload." }
        : dispatcher.Handle(req);
    Console.WriteLine(JsonSerializer.Serialize(res, EngineJsonContext.Default.EngineResponse));
    return res.Success ? 0 : 1;
}
catch (JsonException jex)
{
    var err = new EngineResponse { Success = false, Error = $"Invalid JSON request: {jex.Message}" };
    Console.WriteLine(JsonSerializer.Serialize(err, EngineJsonContext.Default.EngineResponse));
    return 1;
}
